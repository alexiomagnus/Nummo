// Integrity of the Standard archive on a real IndexedDB (docs/test-integrita.md): `npm run test:integrity`. The app's own modules run
// in Chromium with their types stripped, on a synthetic origin and temporary profiles. No build, no account, no personal profile.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { stripTypeScriptTypes } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { after, before, test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { listenLocal, openChromium } from '../../scripts/chromium.mjs';

const root = resolve('.');
let server, profile;
before(async () => {
  profile = mkdtempSync(join(tmpdir(), 'nummo-integrity-'));
  server = await listenLocal(createServer((req, res) => {
    const file = resolve(root, '.' + new URL(req.url, 'http://localhost').pathname);
    if (!file.endsWith('.ts') || !(file.startsWith(join(root, 'src') + sep) || file.startsWith(join(root, 'tests', 'integrity') + sep))) {
      res.setHeader('Content-Type', 'text/html').end('<!doctype html><title>integrity</title>');
      return;
    }
    try { res.setHeader('Content-Type', 'text/javascript').end(stripTypeScriptTypes(readFileSync(file, 'utf8'))); }
    catch { res.writeHead(404).end(); }
  }));
});
after(() => { server?.close(); rmSync(profile, { recursive: true, force: true }); });

// What the tests use in the page.
const setup = `(async () => {
  const [database, local, backup, support, policy] = await Promise.all(['/src/services/localDatabase.ts', '/src/services/localStore.ts', '/src/domain/backup.ts', '/tests/integrity/support.ts', '/src/domain/policy.ts'].map((path) => import(path)));
  const today = policy.civilToday();
  const t = window.t = { ...database, ...local, ...backup, ...support, today,
    open: async (name) => local.createLocalStore(await database.openLocalDatabase(name), new BroadcastChannel(name)),
    expense: (extra = {}) => ({ expense_id: crypto.randomUUID(), amount_minor: 1250, currency: 'EUR', description: 'Caffè', category_id: null, expense_date: today, recurrence: null,
      price_changes: [], status_changes: [], fund_id: null, list_id: null, list_items: [], source: 'web_app', schema_version: 1, ...extra }),
    archive: (seed, size) => backup.archiveAsImport(support.syntheticArchive(seed, size, today)),
    restore: (store, d, mode) => store.importRecords(d.expenses, d.categories, mode, d.funds, d.movements, d.lists, d.budget, d.merchants, d.templates, d.receipts, undefined, d.shared, d.currency, d.trips),
    same: (a, b) => JSON.stringify(support.meaning(a)) === JSON.stringify(support.meaning(b)),
    fails: (promise) => promise.then(() => null, (reason) => reason.message),
    raw: (name, version, upgrade) => new Promise((done, fail) => { const r = indexedDB.open(name, version); r.onupgradeneeded = () => upgrade?.(r.result, r.transaction); r.onsuccess = () => done(r.result); r.onerror = () => fail(r.error); }),
  };
  return true;
})()`;
async function attach(page) {
  const evaluate = async (expression) => {
    const { result, exceptionDetails } = await page.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  const load = async () => {
    await page.send('Page.navigate', { url: server.origin + '/?' + Math.random() });
    for (let i = 0; i < 100 && !(await evaluate(`location.origin === ${JSON.stringify(server.origin)} && document.readyState === 'complete'`).catch(() => false)); i++) await delay(50);
    await evaluate(setup);
  };
  await load();
  return { evaluate, load, run: (work, ...args) => evaluate(`(${work})(...${JSON.stringify(args)})`) };
}
const browse = async (work) => {
  const browser = await openChromium();
  try { return await work(await attach(browser), browser); } finally { await browser.close(); }
};

test('migrazioni: da ogni versione pubblicata, dati identici e leggibili dopo la riapertura', () => browse(async (page) => {
  const latest = await page.evaluate('t.localSchemaVersion');
  for (let version = 1; version < latest; version++) {
    const result = await page.run(async (version) => {
      const name = `old-${version}`, data = t.syntheticArchive(version, 60, t.today);
      const db = await t.raw(name, version, (db, tx) => { for (const step of t.localMigrations.slice(0, version)) step(db, tx); });
      const time = '2026-01-01T00:00:00.000Z', has = (store) => db.objectStoreNames.contains(store);
      // Rows as that version wrote them: no field that came later.
      const expenses = data.expenses.map(({ merchant_id, trip_id, original, skipped_payments, ...e }) => ({ ...e, revision: 1, updated_at: time, ...(merchant_id && has('merchants') ? { merchant_id } : {}) }));
      if (version === 1) for (const e of expenses) { delete e.list_id; delete e.list_items; }
      const rows = { expenses, categories: data.categories.map((c) => ({ ...c, name_key: 'n-' + c.label.toLowerCase(), revision: 1, updated_at: time })), funds: data.funds.map((f) => ({ ...f, revision: 1, updated_at: time })), movements: data.movements,
        ...(has('merchants') ? { merchants: data.merchants } : {}), ...(has('receipts') ? { receipts: data.receipts } : {}) };
      const tx = db.transaction(Object.keys(rows), 'readwrite');
      for (const [store, items] of Object.entries(rows)) for (const row of items) tx.objectStore(store).put(row);
      await new Promise((done, fail) => { tx.oncomplete = done; tx.onabort = () => fail(tx.error); });
      db.close();
      const expected = { ...rows };
      const read = async () => { const store = await t.open(name); const saved = await store.exportSnapshot(); store.close(); return saved; };
      const first = await read(), second = await read();
      return { same: t.same(first, expected), again: t.same(second, first), restorable: t.same(t.archiveAsImport(first), first), count: first.expenses.length };
    }, version);
    assert.deepEqual(result, { same: true, again: true, restorable: true, count: 60 }, `dalla versione ${version}`);
  }
}));

test('migrazione fallita o archivio più recente: errore visibile, dati e versione intatti', () => browse(async (page) => {
  const result = await page.run(async () => {
    // Step 2 cannot create its store, because one with that name is already there.
    let db = await t.raw('broken', 1, (db, tx) => { t.localMigrations[0](db, tx); db.createObjectStore('templates', { keyPath: 'id' }); tx.objectStore('expenses').put({ id: 'kept' }); });
    db.close();
    const broken = await t.fails(t.openLocalDatabase('broken'));
    db = await t.raw('broken');
    const kept = await new Promise((done) => { const r = db.transaction('expenses').objectStore('expenses').count(); r.onsuccess = () => done(r.result); });
    const version = db.version;
    db.close();
    (await t.raw('newer', t.localSchemaVersion + 1, (db) => db.createObjectStore('expenses', { keyPath: 'id' }))).close();
    return { broken, kept, version, newer: await t.fails(t.openLocalDatabase('newer')), expected: [t.storageUnavailable, t.newerDatabase] };
  });
  assert.deepEqual([result.broken, result.kept, result.version, result.newer], [result.expected[0], 1, 1, result.expected[1]]);
}));

test('due schede reali: scritture contemporanee, conflitti espliciti, stessa vista', () => browse(async (first, browser) => {
  const tab = await browser.newPage();
  const second = await attach(tab);
  const start = () => (async () => { window.store = await t.open('tabs'); window.seen = []; window.store.watchExpenses((s) => { window.seen = s.records; }, (e) => { window.seen = e.message; }); })();
  await Promise.all([first.run(start), second.run(start)]);
  const shared = Array.from({ length: 30 }, () => crypto.randomUUID());
  const write = async (shared) => { await Promise.all([...shared.map((expense_id) => store.createExpense(t.expense({ expense_id }))), ...Array.from({ length: 70 }, () => store.createExpense(t.expense()))]); };
  await Promise.all([first.run(write, shared), second.run(write, shared)]);
  assert.equal(await first.evaluate('store.exportSnapshot().then((s) => s.expenses.length)'), 170);
  // Both edit the same revision at once: one wins, the other is told.
  const look = async () => { window.copies = new Map((await store.exportSnapshot()).expenses.map((e) => [e.id, e])); };
  const edit = (id, amount_minor) => { const e = copies.get(id); const { id: _i, created_at, revision, updated_at, ...data } = e; return t.fails(store.updateExpense(e, { ...data, amount_minor })); };
  await Promise.all([first.run(look), second.run(look)]);
  const outcomes = [];
  for (let i = 0; i < 10; i++) outcomes.push(await Promise.all([first.run(edit, shared[i], 1), second.run(edit, shared[i], 2)]));
  const saved = await second.evaluate('store.exportSnapshot().then((s) => s.expenses.map((e) => [e.id, e.amount_minor, e.revision]))');
  outcomes.forEach(([a, b], i) => {
    const [, amount, revision] = saved.find(([id]) => id === shared[i]);
    const wins = [a, b].filter((x) => x === null).length;
    assert.deepEqual([wins, revision, amount], [1, 2, a === null ? 1 : 2], `${a} / ${b}`);
    for (const reason of [a, b]) if (reason !== null) assert.match(reason, /cambiati/);
  });
  await delay(300);
  const view = () => { const list = window.seen.map((e) => `${e.id} ${e.amount_minor} ${e.revision}`); return list.sort().join(); };
  assert.equal(await first.run(view), await second.run(view));
  // A page left open while another one replaces the database (update, data cleared): its next save fails aloud.
  await second.run(() => new Promise((done, fail) => { store.close(); const r = indexedDB.deleteDatabase('tabs'); r.onsuccess = () => done(); r.onerror = () => fail(r.error); }));
  assert.equal(await first.evaluate('t.fails(store.createExpense(t.expense())).then((reason) => reason === t.saveFailed)'), true);
  tab.close();
}));

test('browser ucciso durante i salvataggi: ogni spesa confermata è sul disco', { timeout: 120_000 }, async () => {
  const confirmed = new Set();
  for (let round = 0; round < 4; round++) {
    const browser = await openChromium([], profile);
    const page = await attach(browser);
    const kept = new Set(await page.run(async () => { window.store = await t.open('killed'); return (await store.exportSnapshot()).expenses.map((e) => e.id); }));
    for (const id of confirmed) assert.ok(kept.has(id), `giro ${round}: persa ${id}`);
    assert.ok(kept.size <= confirmed.size + round * 4, 'al più le scritture in corso, mai duplicati');
    await browser.send('Runtime.enable');
    await browser.send('Runtime.addBinding', { name: 'confirmed' });
    const enough = new Promise((done) => {
      let count = 0;
      browser.on((message) => { if (message.method === 'Runtime.bindingCalled') { confirmed.add(message.params.payload); if (++count === 25 + round * 13) done(); } });
    });
    void page.run(() => { for (let lane = 0; lane < 4; lane++) void (async () => { for (;;) { const e = t.expense(); await store.createExpense(e); window.confirmed(e.expense_id); } })(); });
    await enough;
    await browser.kill();
  }
  assert.ok(confirmed.size >= 170);
});

test('browser ucciso o pagina lasciata durante un ripristino: tutto il prima o tutto il dopo', { timeout: 240_000 }, async () => {
  const seen = new Set();
  let browser = await openChromium([], profile);
  let page = await attach(browser);
  await page.run(async () => { const store = await t.open('restore'); await t.restore(store, t.archive(1, 300), 'replace'); store.close(); });
  let duration = 0;
  for (let round = 0; round < 8; round++) {
    await page.run(async () => { window.store = await t.open('restore'); window.next = t.archive(2, 6000); await t.restore(store, t.archive(1, 300), 'replace'); });
    // The first round measures; the others stop at different points of the write.
    if (round === 0) {
      duration = await page.run(async () => { const from = performance.now(); await t.restore(store, next, 'replace'); return performance.now() - from; });
      continue;
    }
    await page.run(() => { void t.restore(store, next, 'replace'); });
    await delay(duration * round / 7);
    if (round % 2) { await browser.kill(); browser = await openChromium([], profile); page = await attach(browser); } else await page.load();
    const state = await page.run(async () => { const store = await t.open('restore'); const saved = await store.exportSnapshot(); store.close();
      return t.same(saved, t.archive(1, 300)) ? 'before' : t.same(saved, t.archive(2, 6000)) ? 'after' : `mixed ${saved.expenses.length}`; });
    assert.match(state, /^(before|after)$/, `giro ${round}`);
    seen.add(state);
  }
  await browser.close();
  assert.ok(seen.has('before'), 'almeno un’interruzione prima della conferma');
});

test('spazio esaurito: errore visibile, archivio intatto, poi si riprende', () => browse(async (page, browser) => {
  // Set before the database is opened: Chromium keeps the space left it has read.
  await browser.send('Storage.overrideQuotaForOrigin', { origin: server.origin, quotaSize: 1_500_000 });
  await page.run(async () => { window.store = await t.open('quota'); await t.restore(store, t.archive(3, 200), 'replace'); });
  const full = await page.run(async () => ({ error: await t.fails(t.restore(store, t.archive(4, 8000), 'replace')), expected: t.saveFailed, same: t.same(await store.exportSnapshot(), t.archive(3, 200)) }));
  assert.equal(full.error, full.expected);
  assert.equal(full.same, true);
  // Room again: the same page saves without a reload, as soon as Chromium looks at the space left anew.
  await browser.send('Storage.overrideQuotaForOrigin', { origin: server.origin });
  let error = '';
  for (let i = 0; i < 60 && error !== null; i++) { error = await page.run(() => t.fails(store.createExpense(t.expense()))); if (error !== null) await delay(500); }
  assert.equal(error, null);
  assert.equal(await page.run(async () => (await store.exportSnapshot()).expenses.length), 201);
}));

test('riga illeggibile nel database: lettura, esportazione e importazione si fermano con un errore, nulla viene riscritto', () => browse(async (page) => {
  const result = await page.run(async () => {
    const store = await t.open('malformed');
    await t.restore(store, t.archive(5, 50), 'replace');
    const db = await t.raw('malformed');
    const all = () => new Promise((done) => { const r = db.transaction('expenses').objectStore('expenses').getAll(); r.onsuccess = () => done(JSON.stringify(r.result)); });
    await new Promise((done) => { const tx = db.transaction('expenses', 'readwrite'); tx.objectStore('expenses').put({ id: 'broken', amount_minor: NaN }); tx.oncomplete = done; });
    const before = await all();
    const errors = [await t.fails(store.exportSnapshot()), await t.fails(t.restore(store, t.archive(6, 10), 'merge')), await t.fails(t.restore(store, t.archive(6, 10), 'replace')),
      await new Promise((done) => store.watchExpenses(() => done(null), (reason) => done(reason.message)))];
    return { errors, unchanged: before === await all() };
  });
  for (const error of result.errors) assert.match(error ?? '', /Archivio non valido/);
  assert.equal(result.unchanged, true);
}));

// Deep tier, before a release: NUMMO_INTEGRITY_VOLUME=100000 npm run test:integrity
const volume = Number(process.env.NUMMO_INTEGRITY_VOLUME ?? 0);
test('archivio grande su IndexedDB: ripristino, riapertura, modifica ed esportazione', { skip: volume ? false : 'solo con NUMMO_INTEGRITY_VOLUME', timeout: 300_000 }, (t) => browse(async (page) => {
  // Started and then polled: a single call would outlive the timeout of the connection.
  await page.run((size) => { window.done = null; void (async () => {
    const from = performance.now(), data = t.archive(size, size), made = performance.now();
    let store = await t.open('volume');
    await t.restore(store, data, 'replace');
    const written = performance.now();
    store.close();
    store = await t.open('volume');
    const saved = await store.exportSnapshot(), read = performance.now();
    const { id: _i, created_at, revision, updated_at, ...first } = saved.expenses[0];
    await store.updateExpense(saved.expenses[0], { ...first, amount_minor: 4242 });
    await store.removeExpense(saved.expenses[1]);
    const after = await store.exportSnapshot();
    return { count: saved.expenses.length, same: t.same(saved, data), after: after.expenses.length, edited: after.expenses.find((e) => e.id === saved.expenses[0].id).amount_minor,
      restorable: t.same(t.archiveAsImport(after), after), ms: { generate: made - from, write: written - made, reopen: read - written } };
  })().then((value) => { window.done = value; }, (reason) => { window.done = { error: String(reason) }; }); }, volume);
  let result = null;
  while (!result) { await delay(1000); result = await page.evaluate('window.done').catch(() => null); }
  t.diagnostic(JSON.stringify(result));
  assert.deepEqual([result.error, result.count, result.same, result.after, result.edited, result.restorable], [undefined, volume, true, volume - 1, 4242, true]);
}));
