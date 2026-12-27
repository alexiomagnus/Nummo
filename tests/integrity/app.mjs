// The interface while the device is writing (docs/test-integrita.md), on the demo build (`npm run build:demo`) in Standard mode.
// The write is held by another transaction, as on a slow device: what the page says meanwhile must be true.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { openChromium, serveBuild } from '../../scripts/chromium.mjs';

const skip = existsSync('dist-demo/index.html') ? false : 'manca dist-demo: npm run build:demo';
async function app(work) {
  const server = await serveBuild('dist-demo');
  const browser = await openChromium(['--lang=it-IT', '--accept-lang=it-IT', '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']);
  const { send } = browser;
  const evaluate = async (expression) => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  const until = async (expression, name) => {
    for (let i = 0; i < 200; i++) { const value = await evaluate(expression).catch(() => null); if (value) return value; await delay(75); }
    throw new Error('Timeout: ' + name);
  };
  try {
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: server.origin + '/manifest.webmanifest' });
    await until(`location.origin === ${JSON.stringify(server.origin)}`, 'origin');
    await evaluate(`localStorage.setItem('nummo.storageMode.v1', 'standard'); localStorage.setItem('nummo.preferences.v1', '{"language":"it"}')`);
    // A category to choose: the app creates its default ones at the first start.
    await send('Page.navigate', { url: server.origin + '/' });
    const rows = (store) => `new Promise((done) => { const o = indexedDB.open('nummo-local'); o.onsuccess = () => { const r = o.result.transaction('${store}').objectStore('${store}').getAll(); r.onsuccess = () => { o.result.close(); done(r.result); }; }; })`;
    const category = (await until(`document.querySelector('[role=navigation]') && ${rows('categories')}.then((c) => c.length ? c : null)`, 'default categories'))[0].label;
    // First start: the currency of the archive, proposed from the language of the browser (euro).
    const next = `[...document.querySelectorAll('[role=dialog] button, [role=dialog] [role=button]')].find((e) => e.textContent.trim() === 'Continua')`;
    await until(`document.querySelector('[role=dialog]')?.textContent.includes('(EUR)') && !!${next}`, 'currency choice');
    await evaluate(`${next}.click()`);
    await until(`${rows('settings')}.then((all) => all.some((row) => row.currency === 'EUR')) && !document.querySelector('[role=dialog]')`, 'currency saved');
    const text = 'Prova doppia pressione';
    const button = `[...document.querySelectorAll('button,[role=button]')].find((e) => !e.closest('[inert]') && e.getClientRects().length && e.textContent.trim() === 'Salva spesa')`;
    const fill = async () => {
      await send('Page.navigate', { url: 'about:blank' });
      await send('Page.navigate', { url: server.origin + '/#nuova?' + new URLSearchParams({ importo: '12,34', descrizione: text, categoria: category }) });
      await until(`[...document.querySelectorAll('input,textarea')].some((e) => e.value === ${JSON.stringify(text)}) && !!${button} && ${button}.getAttribute('aria-disabled') !== 'true'`, 'filled form');
      await delay(400);
    };
    // Holds every write until `release()`.
    const hold = () => evaluate(`new Promise((ready) => { const o = indexedDB.open('nummo-local'); o.onsuccess = () => {
      const store = o.result.transaction([...o.result.objectStoreNames], 'readwrite').objectStore('meta'); let held = true; window.release = () => { held = false; o.result.close(); };
      const spin = () => { if (held) store.get('x').onsuccess = spin; }; spin(); ready(true); }; })`);
    const press = (times) => evaluate(`(() => { const e = ${button}; for (let i = 0; i < ${times}; i++) e.click(); return true; })()`);
    const filled = `[...document.querySelectorAll('input,textarea')].some((e) => e.value === ${JSON.stringify(text)})`;
    await work({ evaluate, until, fill, hold, press, filled, send, expenses: () => evaluate(rows('expenses')), url: server.origin });
  } finally { await browser.close(); server.close(); }
}

test('interfaccia: pressioni ripetute durante un salvataggio lento, una sola spesa e nessuna conferma anticipata', { skip }, () => app(async ({ evaluate, until, fill, hold, press, filled, expenses }) => {
  await fill();
  await hold();
  await press(3);
  await delay(800);
  await press(2).catch(() => {});
  assert.equal(await evaluate(filled), true, 'finché il dispositivo non ha scritto, il modulo resta compilato');
  await evaluate('release()');
  await until(`!(${filled})`, 'form cleared after the write');
  await delay(300);
  const saved = await expenses();
  assert.deepEqual(saved.map((e) => [e.description, e.amount_minor]), [['Prova doppia pressione', 1234]]);
}));

test('interfaccia: pagina chiusa mentre il salvataggio è in corso, poi ripetuto: mai una riga a metà', { skip }, () => app(async ({ fill, hold, press, expenses, until, filled }) => {
  await fill();
  await hold();
  await press(1);
  await fill();
  assert.ok((await expenses()).length <= 1);
  const before = (await expenses()).length;
  await press(1);
  await until(`!(${filled})`, 'saved after reopening');
  const saved = await expenses();
  assert.equal(saved.length, before + 1);
  for (const e of saved) assert.deepEqual([e.amount_minor, e.revision, e.currency], [1234, 1, 'EUR']);
}));

test('interfaccia: spazio esaurito, errore visibile, dati del modulo conservati, poi il salvataggio riesce', { skip }, () => app(async ({ evaluate, until, fill, press, filled, expenses }) => {
  await fill();
  await evaluate(`window.realPut = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function () { throw new DOMException('full', 'QuotaExceededError'); }; true`);
  await press(1);
  await until(`document.body.textContent.includes('Salvataggio sul dispositivo non riuscito')`, 'visible error');
  assert.equal(await evaluate(filled), true);
  assert.equal((await expenses()).length, 0);
  await evaluate('IDBObjectStore.prototype.put = realPut; true');
  await press(1);
  await until(`!(${filled})`, 'saved at the second attempt');
  assert.equal((await expenses()).length, 1);
}));

test('interfaccia: un backup che non si potrebbe ripristinare non è mai dato per riuscito', { skip }, () => app(async ({ evaluate, until }) => {
  const click = (name) => until(`(() => { const e = [...document.querySelectorAll('button,[role=button],[role=menuitem]')].find((e) => e.getClientRects().length && !e.closest('[inert]')
    && (e.getAttribute('aria-label') === ${JSON.stringify(name)} || e.textContent.trim().startsWith(${JSON.stringify(name)}))); e?.click(); return !!e; })()`, name);
  await evaluate(`window.files = 0; const make = URL.createObjectURL; URL.createObjectURL = (blob) => { if (blob.type.includes('json')) window.files++; return make.call(URL, blob); }; true`);
  await click('Menu');
  await click('Archiviazione e backup');
  await click('Scarica backup (JSON)');
  await until(`document.body.textContent.includes('Backup completo esportato.')`, 'a good archive is exported');
  // A list over the limit, as two tabs could leave it before 27 December 2026.
  await evaluate(`new Promise((done) => { const o = indexedDB.open('nummo-local'); o.onsuccess = () => { const tx = o.result.transaction(['lists', 'listItems'], 'readwrite'), id = crypto.randomUUID(), time = new Date().toISOString();
    tx.objectStore('lists').put({ id, name: 'Piena', category_id: null, total_minor: null, expense_id: null, created_at: time, updated_at: time });
    for (let i = 0; i <= 500; i++) tx.objectStore('listItems').put({ id: crypto.randomUUID(), list_id: id, name: 'P' + i, checked: false, position: i }); tx.oncomplete = () => { o.result.close(); done(true); }; }; })`);
  await until(`!document.body.textContent.includes('Backup completo esportato.')`, 'first message gone');
  await click('Scarica backup (JSON)');
  await until(`document.body.textContent.includes('non riuscirebbe a ripristinarlo')`, 'visible warning');
  assert.equal(await evaluate(`document.body.textContent.includes('Backup completo esportato.')`), false);
  assert.equal(await evaluate('window.files'), 2, 'il file resta comunque all’utente');
}));
