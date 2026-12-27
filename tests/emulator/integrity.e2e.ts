// Integrity of the Avanzata archive on the emulators (docs/test-integrita.md): the same operations give the same archive in both
// modes, races between devices, interruptions. Demo project, synthetic data only. The archive is emptied at the start.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initializeApp, deleteApp } from 'firebase/app';
import { initializeAuth, connectAuthEmulator, signInWithCredential, GoogleAuthProvider } from 'firebase/auth';
import { initializeFirestore, connectFirestoreEmulator, disableNetwork, enableNetwork, terminate, waitForPendingWrites } from 'firebase/firestore';
import { archiveAsImport, makeBackup, parseBackup, type ImportData } from '../../src/domain/backup.ts';
import { dataOf, type ExpenseData } from '../../src/domain/expense.ts';
import type { SyncedExpense, SyncedFund } from '../../src/domain/firestore.ts';
import { emptyFund } from '../../src/domain/funds.ts';
import { civilToday } from '../../src/domain/policy.ts';
import type { DataStore } from '../../src/services/dataStore.ts';
import { createFirestoreStore } from '../../src/services/firestoreStore.ts';
import { createMemoryDatabase } from '../../src/services/localDatabase.ts';
import { createLocalStore } from '../../src/services/localStore.ts';
import { addDays, meaning, random, syntheticArchive } from '../integrity/support.ts';

await import('../../scripts/seed-demo.ts');
async function client(name: string) {
  const app = initializeApp({ projectId: 'demo-nummo', apiKey: 'demo-key', appId: 'demo-app' }, name);
  const auth = initializeAuth(app);
  connectAuthEmulator(auth, `http://127.0.0.1:${process.env.AUTH_PORT ?? 9099}`, { disableWarnings: true });
  const db = initializeFirestore(app, {});
  connectFirestoreEmulator(db, '127.0.0.1', Number(process.env.FIRESTORE_PORT ?? 8180));
  await signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: '100000000000000000001', email: 'proprietario@example.com', email_verified: true })));
  return { app, db, store: createFirestoreStore(db, auth.currentUser!.uid) };
}
const today = civilToday();
const uuid = () => crypto.randomUUID();
const expense = (extra: Partial<ExpenseData> = {}) => ({ expense_id: uuid(), amount_minor: 1250, currency: 'EUR' as const, description: 'Caffè', category_id: null, expense_date: today, recurrence: null,
  price_changes: [], status_changes: [], fund_id: null, list_id: null, list_items: [], source: 'web_app' as const, schema_version: 1 as const, ...extra });
const recovery = async (store: DataStore) => { const at = new Date(); return { at: at.toISOString(), json: makeBackup(await store.exportSnapshot(), at) }; };
const load = async (store: DataStore, d: ImportData, mode: 'merge' | 'replace') => store.importRecords(d.expenses, d.categories, mode, d.funds, d.movements, d.lists, d.budget, d.merchants, d.templates, d.receipts,
  mode === 'replace' ? await recovery(store) : undefined, d.shared, d.currency, d.trips);
const nothing: ImportData = { expenses: [], categories: [], funds: [], movements: [], lists: [], currency: 'EUR' };
const local = () => createLocalStore(createMemoryDatabase(), null);
// The two modes stamp their own creation time.
const untimed = (value: unknown) => JSON.parse(JSON.stringify(value, (key, v) => key === 'created_at' ? undefined : v)) as unknown;

test('integrità in Avanzata', { timeout: 300_000 }, async (t) => {
  const first = await client('integrity-first'), second = await client('integrity-second');
  try {
    await load(first.store, nothing, 'replace');

    for (const seed of [7, 8]) await t.test(`stesse operazioni in Standard e in Avanzata, stesso archivio (seme ${seed})`, async () => {
      await load(first.store, nothing, 'replace');
      const r = random(seed), standard = local(), remote = first.store;
      const both = async (work: (store: DataStore) => Promise<unknown>) => {
        const outcome = (p: Promise<unknown>) => p.then(() => 'ok', (reason: Error) => reason.message);
        const [a, b] = [await outcome(work(standard)), await outcome(work(remote))];
        assert.equal(a === 'ok', b === 'ok', `Standard: ${a}; Avanzata: ${b}`);
      };
      const trip = r.uuid(), fund = r.uuid();
      await both((store) => store.saveTrip(trip, { name: 'Londra', currency: 'GBP', start_date: '2026-12-01', end_date: null, rate: '1.2', archived: false }));
      await both((store) => store.saveFund(fund, emptyFund('Casa', '2024-01-01', 0)));
      const make = (): ExpenseData => {
        const kind = r.int(0, 3), { expense_id: _, ...base } = expense({ amount_minor: r.int(1, 99_999), expense_date: addDays(today, -r.int(0, 700)), fund_id: r.chance(0.5) ? fund : null });
        if (kind === 0) return { ...base, trip_id: trip, original: { currency: 'GBP', amount_minor: r.int(1, 9999), rate: '1.2' } };
        if (kind === 1) return { ...base, recurrence: 'monthly', price_changes: [{ index: 2, amount_minor: 700, once: false }], ...(r.chance(0.5) ? { skipped_payments: [1] } : {}), ...(r.chance(0.5) ? { status_changes: [{ date: today, status: 'cancelled' }] } : {}) };
        return base;
      };
      const ids: string[] = [];
      for (let step = 0; step < 60; step++) {
        const action = r.int(0, 5);
        if (action <= 1 || !ids.length) { const expense_id = r.uuid(), data = make(); ids.push(expense_id); await both((store) => store.createExpense({ expense_id, ...data })); }
        else {
          const id = r.pick(ids), data = make(), stale = action === 5;
          await both(async (store) => {
            const saved = (await store.exportSnapshot()).expenses.find((e) => e.id === id) as SyncedExpense | undefined;
            if (!saved) throw new Error('eliminata');
            const seen = stale ? { ...saved, revision: saved.revision + 1 } : saved;
            await (action === 2 ? store.removeExpense(seen) : store.updateExpense(seen, data));
          });
        }
      }
      assert.deepEqual(untimed(meaning(await remote.exportSnapshot())), untimed(meaning(await standard.exportSnapshot())));
    });

    await t.test('da Standard ad Avanzata e ritorno: equivalenza semantica, ripetizione senza effetti', async () => {
      const data = syntheticArchive(77, 500, today), standard = local();
      await load(standard, archiveAsImport(data), 'replace');
      await load(first.store, nothing, 'replace');
      const source = archiveAsImport(await standard.exportSnapshot());
      await load(first.store, source, 'merge');
      const moved = await second.store.exportSnapshot();
      assert.deepEqual(meaning(moved), meaning(data));
      await load(second.store, source, 'merge');
      assert.deepEqual(await first.store.exportSnapshot(), moved);
      const back = local();
      await load(back, parseBackup(JSON.parse(makeBackup(moved))), 'replace');
      assert.deepEqual(meaning(await back.exportSnapshot()), meaning(data));
    });

    await t.test('due dispositivi sulla stessa revisione: uno solo vince, l’altro riceve il conflitto', async () => {
      const request = expense();
      await first.store.createExpense(request);
      for (let i = 1; i <= 8; i++) {
        const saved = (await second.store.exportSnapshot()).expenses.find((e) => e.id === request.expense_id) as SyncedExpense;
        const outcomes = await Promise.all([first, second].map(({ store }, n) => store.updateExpense(saved, { ...dataOf(saved), amount_minor: i * 10 + n }).then(() => true, () => false)));
        assert.equal(outcomes.filter(Boolean).length, 1);
        const after = (await second.store.exportSnapshot()).expenses.find((e) => e.id === request.expense_id) as SyncedExpense;
        assert.deepEqual([after.revision, after.amount_minor], [saved.revision + 1, i * 10 + outcomes.indexOf(true)]);
      }
    });

    await t.test('spesa in coda offline con un esercente eliminato altrove: il backup resta ripristinabile', async () => {
      await load(first.store, nothing, 'replace');
      await first.store.createMerchant('Amazon');
      await disableNetwork(first.db);
      const request = expense({ merchant_id: 'm-amazon' });
      let confirmed = false;
      const queued = first.store.createExpense(request).then(() => { confirmed = true; });
      await second.store.removeMerchant({ id: 'm-amazon', name: 'Amazon' });
      assert.equal(confirmed, false, 'nessuna conferma mentre è offline');
      await enableNetwork(first.db);
      await queued;
      await waitForPendingWrites(first.db);
      const saved = await second.store.exportSnapshot();
      assert.deepEqual([saved.merchants.length, saved.expenses[0]!.merchant_id], [0, 'm-amazon'], 'lo stato di partenza del difetto');
      const file = parseBackup(JSON.parse(makeBackup(saved)));
      await load(second.store, file, 'merge');
      assert.deepEqual((await first.store.exportSnapshot()).merchants, [{ id: 'm-amazon', name: 'Amazon' }]);
    });

    await t.test('fondo con un nome già usato da un altro dispositivo: rifiutato', async () => {
      await first.store.saveFund(uuid(), emptyFund('Casa', today, 0));
      await assert.rejects(second.store.saveFund(uuid(), emptyFund('CASA', today, 0)), /Esiste già un fondo/);
      const saved = (await second.store.exportSnapshot()).funds[0] as SyncedFund;
      await second.store.saveFund(saved.id, emptyFund('casa', today, 0), saved);
      assert.equal((await first.store.exportSnapshot()).funds.length, 1);
    });

    await t.test('file con date di creazione nel futuro: rifiutato prima di scrivere o eliminare', async () => {
      const before = await first.store.exportSnapshot();
      const data = { ...nothing, expenses: [{ ...dataOf(expense()), id: uuid(), created_at: '2031-01-01T00:00:00.000Z' }] };
      for (const mode of ['merge', 'replace'] as const) await assert.rejects(load(first.store, data, mode), /controlla data e ora/);
      assert.deepEqual(await first.store.exportSnapshot(), before);
    });
    // Last: the emulator keeps the locks of the abandoned transaction for a minute.
    await t.test('app chiusa a metà di un’unione, ripetuta: archivio completo, nessun duplicato', async () => {
      const data = archiveAsImport(syntheticArchive(78, 3000, today));
      await load(first.store, nothing, 'replace');
      const closing = await client('integrity-closing');
      const running = load(closing.store, data, 'merge').then(() => 'finished', () => 'interrupted');
      while ((await second.store.exportSnapshot()).expenses.length === 0) { /* the first group is on its way */ }
      await terminate(closing.db);
      assert.equal(await Promise.race([running, new Promise<string>((done) => setTimeout(done, 10_000, 'pending').unref())]) === 'finished', false, 'mai dichiarata completa');
      await deleteApp(closing.app);
      const partial = (await second.store.exportSnapshot()).expenses.length;
      assert.ok(partial > 0 && partial < 3000, `parziale: ${partial}`);
      await load(second.store, data, 'merge');
      assert.deepEqual(meaning(await first.store.exportSnapshot()), meaning(data));
    });
  } finally {
    for (const { app, db } of [first, second]) { await terminate(db); await deleteApp(app); }
  }
});
