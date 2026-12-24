import assert from 'node:assert/strict';
import { test } from 'node:test';
import { csvOverlap, csvToImport, csvAmountMinor, csvDate, readCsvTable } from '../src/domain/csvImport.ts';
import { exportCsv, parseBackup, makeBackup, planImport } from '../src/domain/backup.ts';
import type { ExpenseRecord } from '../src/domain/contract.ts';

const none = { categories: [], funds: [], merchants: [] };
const today = '2026-11-27';
const head = 'Data;Descrizione;Categoria;Importo;Valuta;Ricorrenza;Fondo;Esercente\r\n';

test('CSV import: amounts and dates in the usual spreadsheet forms', () => {
  assert.equal(csvAmountMinor('12,50'), 1250);
  assert.equal(csvAmountMinor('1.234,56'), 123456);
  assert.equal(csvAmountMinor('1234.5'), 123450);
  assert.equal(csvAmountMinor('€ 3'), 300);
  assert.equal(csvAmountMinor('-3,00'), null);
  assert.equal(csvAmountMinor('0'), null);
  assert.equal(csvDate('2026-02-28'), '2026-02-28');
  assert.equal(csvDate('5/3/2026'), '2026-03-05');
  assert.equal(csvDate('2026-02-30'), null);
});

test('CSV import: quoted cells, BOM, formula apostrophe, other separators', () => {
  assert.deepEqual(readCsvTable('﻿a;b\r\n"x;y";"he said ""hi"""\r\n'), [['a', 'b'], ['x;y', 'he said "hi"']]);
  assert.deepEqual(readCsvTable('a,b\n1,2'), [['a', 'b'], ['1', '2']]);
  const r = csvToImport(`${head}2026-01-05;"'=1+1";;"3,00";EUR;;;\r\n`, none, today);
  assert.equal(r.data.expenses[0]!.description, '=1+1');
});

test('CSV import: categories and merchants by name, unknown funds left out, bad rows skipped with the line', () => {
  const cats = [{ id: '22222222-2222-4222-8222-222222222222', label: 'Alimentari', icon: null }];
  const text = head + [
    '2026-01-05;Spesa;alimentari;"10,00";EUR;;Casa;coop italia',
    '2026-01-06;Cinema;Svago;"8,00";EUR;;;',
    'ieri;Rotta;;"1,00";EUR;;;',
    '2026-01-07;Dollari;;"1,00";USD;;;',
    '2030-01-01;Futura;;"1,00";EUR;;;',
    '2026-01-08;Zero;;"0";EUR;;;',
  ].join('\r\n');
  const r = csvToImport(text, { categories: cats, funds: [], merchants: [] }, today);
  assert.equal(r.data.expenses.length, 2);
  assert.equal(r.data.expenses[0]!.category_id, cats[0]!.id);
  assert.equal(r.data.categories.length, 1);
  assert.equal(r.data.categories[0]!.label, 'Svago');
  assert.deepEqual(r.unknownFunds, ['Casa']);
  assert.equal(r.data.expenses[0]!.fund_id, null);
  assert.equal(r.data.merchants![0]!.name, 'Coop Italia');
  assert.deepEqual(r.skipped.map((s) => s.line), [4, 5, 6, 7]);
  assert.throws(() => csvToImport('Foo;Bar\r\n1;2', none, today), /colonne/);
});

test('CSV import: same file twice adds nothing; identical rows stay two expenses; export → import round trip', () => {
  const text = head + '2026-01-05;Caffè;;"1,20";EUR;;;Bar\r\n2026-01-05;Caffè;;"1,20";EUR;;;Bar\r\n';
  const first = csvToImport(text, none, today);
  assert.equal(first.data.expenses.length, 2);
  const again = csvToImport(text, none, today);
  assert.deepEqual(again.data.expenses.map((e) => e.id), first.data.expenses.map((e) => e.id));
  const plan = planImport(first.data, { expenses: first.data.expenses, categories: [], merchants: first.data.merchants }, 'merge');
  assert.equal(plan.addExpenses.length, 0);
  assert.equal(plan.conflicts.length, 0);
  // The exported CSV is read back; the data also passes the backup validation.
  const exported = exportCsv(first.data.expenses as ExpenseRecord[], [], today, [], first.data.merchants);
  const back = csvToImport(exported, { categories: [], funds: [], merchants: first.data.merchants! }, today);
  assert.deepEqual(back.data.expenses.map((e) => e.id), first.data.expenses.map((e) => e.id));
  parseBackup(JSON.parse(makeBackup(back.data)));
});

const saved = (id: string, over: Partial<ExpenseRecord> = {}): ExpenseRecord => ({ id: `${id.repeat(8)}-1111-4111-8111-111111111111`, amount_minor: 1000, currency: 'EUR', description: 'Spesa',
  category_id: null, expense_date: '2026-01-05', recurrence: null, price_changes: [], status_changes: [], fund_id: null, list_id: null, list_items: [], source: 'web_app', schema_version: 1,
  created_at: '2026-01-05T10:00:00.000Z', ...over });
const added = (data: Parameters<typeof planImport>[0], expenses: ExpenseRecord[], categories: typeof none.categories = []) => {
  const plan = planImport(data, { expenses, categories }, 'merge');
  assert.deepEqual(plan.conflicts, []);
  return plan.addExpenses.map((e) => e.description);
};

test('CSV overlap: the archive’s own export, read back, adds nothing unless asked (subscriptions included)', () => {
  const app = [saved('1'), saved('2', { description: 'Netflix', recurrence: 'monthly', expense_date: '2026-09-10' })];
  const { data } = csvToImport(exportCsv(app, [], today), none, today);
  const overlap = csvOverlap(data, app, today);
  assert.deepEqual(added(overlap.fresh, app), []);
  assert.deepEqual(overlap.duplicates, ['Spesa', 'Netflix', 'Netflix', 'Netflix']);
  assert.equal(added(overlap.all, app).length, 4);
});

test('CSV overlap: one saved payment answers for one row; another day, amount or description is new', () => {
  const rows = ['2026-01-05;SPESA;;"10,00"', '2026-01-05;Spesa;;"10,00"', '2026-01-06;Spesa;;"10,00"', '2026-01-05;Spesa;;"10,01"', '2026-01-05;Spesa Coop;;"10,00"'];
  const { data } = csvToImport(head + rows.join('\r\n'), none, today);
  const app = [saved('1')];
  const overlap = csvOverlap(data, app, today);
  assert.equal(overlap.duplicates.length, 1);
  assert.equal(overlap.fresh.expenses.length, 4);
  // Imported, then the same file again: nothing more, and nothing asked about the rows it added itself.
  const archive = [...app, ...overlap.fresh.expenses];
  const again = csvOverlap(data, archive, today);
  assert.deepEqual(added(again.fresh, archive), []);
  assert.equal(again.duplicates.length, 1);
});

test('CSV overlap: expenses edited and categories renamed after an import never block the next one', () => {
  const file = `${head}2026-01-05;Cinema;Svago;"8,00"\r\n2026-01-06;Libro;;"5,00"\r\n`;
  const first = csvToImport(file, none, today).data;
  const categories = first.categories.map((c) => ({ ...c, label: 'Tempo libero' }));
  const archive = first.expenses.map((e) => e.description === 'Libro' ? { ...e, amount_minor: 600 } : e);
  const next = csvToImport(`${file}2026-01-07;Teatro;Svago;"20,00"\r\n`, { ...none, categories }, today);
  assert.equal(next.newCategories, 0);
  const overlap = csvOverlap(next.data, archive, today);
  assert.equal(overlap.edited, 1);
  assert.deepEqual(added(overlap.fresh, archive, categories as never), ['Teatro']);
  assert.deepEqual(added(overlap.all, archive, categories as never), ['Teatro']);
  assert.equal(overlap.fresh.expenses.at(-1)!.category_id, categories[0]!.id);
});

test('CSV overlap: a category or merchant used only by the rows left out is not created', () => {
  const { data } = csvToImport(`${head}2026-01-05;Spesa;Nuova;"10,00";EUR;;;Coop\r\n`, none, today);
  const overlap = csvOverlap(data, [saved('1')], today);
  assert.deepEqual([overlap.fresh.expenses, overlap.fresh.categories, overlap.fresh.merchants], [[], [], []]);
  assert.deepEqual([overlap.all.expenses.length, overlap.all.categories.length, overlap.all.merchants!.length], [1, 1, 1]);
});
