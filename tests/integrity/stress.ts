// Integrity on large archives, deep tier (docs/test-integrita.md): `npm run test:stress`, before a release. Same seed, same data.
// NUMMO_STRESS_SIZES=100,1000 limits the sizes. Durations are printed, never asserted: they depend on the machine.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { archiveAsImport, exportCsv, makeBackup, parseBackup, planImport, type ImportData } from '../../src/domain/backup.ts';
import { csvToImport } from '../../src/domain/csvImport.ts';
import { dataOf } from '../../src/domain/expense.ts';
import type { SyncedExpense } from '../../src/domain/firestore.ts';
import { balanceAt, monthOverview } from '../../src/domain/funds.ts';
import { expandOccurrences } from '../../src/domain/history.ts';
import { createMemoryDatabase } from '../../src/services/localDatabase.ts';
import { createLocalStore } from '../../src/services/localStore.ts';
import { expectedBalance, expectedPayments, meaning, random, syntheticArchive } from './support.ts';

const today = '2026-12-27';
// The limit of an import file in BackupActions.tsx.
const maxFileBytes = 64_000_000;
const sizes = (process.env.NUMMO_STRESS_SIZES ?? '100,1000,10000,50000,100000').split(',').map(Number);
for (const size of sizes) test(`stress: ${size} spese`, { timeout: 600_000 }, async (t) => {
  const timed = async <T>(name: string, work: () => T | Promise<T>): Promise<T> => { const from = performance.now(); const value = await work(); t.diagnostic(`${name}: ${Math.round(performance.now() - from)} ms`); return value; };
  const store = () => createLocalStore(createMemoryDatabase(), null);
  const restore = (target: ReturnType<typeof store>, d: ImportData, mode: 'merge' | 'replace') => target.importRecords(d.expenses, d.categories, mode, d.funds, d.movements, d.lists, d.budget, d.merchants, d.templates, d.receipts, undefined, d.shared, d.currency, d.trips);
  const data = syntheticArchive(size, size, today, 10);
  assert.equal(new Set(data.expenses.map((e) => e.id)).size, size);
  const json = await timed('backup scritto', () => makeBackup(data));
  const bytes = Buffer.byteLength(json);
  t.diagnostic(`file: ${(bytes / 1e6).toFixed(1)} MB`);
  const file = await timed('backup letto', () => parseBackup(JSON.parse(json)));
  assert.deepEqual(meaning(file), meaning(data));
  assert.ok(bytes <= maxFileBytes, `il backup supera il limite di importazione: ${bytes}`);

  const archive = store();
  await timed('ripristino', () => restore(archive, file, 'replace'));
  await timed('unione ripetuta', () => restore(archive, file, 'merge'));
  const saved = await archive.exportSnapshot();
  assert.deepEqual(meaning(saved), meaning(data));

  await timed('totali', () => {
    const payments = new Map(data.expenses.map((e) => [e.id, expectedPayments(e, today)]));
    const expected = [...payments.values()].flat(), actual = expandOccurrences(saved.expenses, today);
    assert.equal(actual.length, expected.length);
    assert.equal(actual.reduce((sum, o) => sum + BigInt(o.amount_minor), 0n), expected.reduce((sum, p) => sum + p.amount, 0n));
    const sources = { funds: saved.funds, movements: saved.movements, expenses: saved.expenses };
    for (const fund of saved.funds) assert.equal(BigInt(balanceAt(sources, fund.id, today, today)), expectedBalance(fund, data.movements, payments, data.expenses, today));
    assert.equal(BigInt(monthOverview(sources, '2026-12', today).spent), expected.filter((p) => p.date.startsWith('2026-12')).reduce((sum, p) => sum + p.amount, 0n));
  });

  // Edits and deletions scattered in the archive touch those rows only.
  const r = random(size), edited = new Set<string>(), removed = new Set<string>();
  await timed('40 modifiche ed eliminazioni', async () => {
    for (let i = 0; i < 40; i++) {
      const target = r.pick(saved.expenses) as SyncedExpense;
      if (edited.has(target.id) || removed.has(target.id)) continue;
      if (i % 2) { await archive.removeExpense(target); removed.add(target.id); }
      else { await archive.updateExpense(target, { ...dataOf(target), amount_minor: 4242 }); edited.add(target.id); }
    }
  });
  const plan = planImport(archiveAsImport(await archive.exportSnapshot()), { ...saved }, 'replace');
  assert.deepEqual([new Set(plan.addExpenses.map((e) => e.id)), new Set(plan.removeExpenseIds)], [edited, new Set([...edited, ...removed])].map((s) => new Set(s)));

  await timed('CSV andata e ritorno', () => {
    const oneOff = data.expenses.filter((e) => !e.recurrence);
    const back = csvToImport(exportCsv(oneOff, data.categories, today, data.funds, data.merchants), { categories: data.categories, funds: data.funds, merchants: data.merchants ?? [] }, today);
    assert.equal(back.skipped.length, 0);
    assert.equal(back.data.expenses.length, oneOff.length);
    assert.equal(back.data.expenses.reduce((sum, e) => sum + BigInt(e.amount_minor), 0n), oneOff.reduce((sum, e) => sum + BigInt(e.amount_minor), 0n));
  });
});
