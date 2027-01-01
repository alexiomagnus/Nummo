import assert from 'node:assert/strict';
import { test } from 'node:test';
import { searchAndSort, type Occurrence } from '../src/domain/history.ts';
import { expenseMonths, monthsBetween, recentMonths } from '../src/features/history/expenseMonths.ts';

const item = (key: string, date: string, amount_minor: number, description = 'Pane'): Occurrence => ({
  key, expenseId: key, index: 0, date, amount_minor, description, category_id: null, recurrence: null, created_at: '2026-11-01T10:00:00.000Z',
});

test('riepiloghi mensili: mesi civili distinti per anno, anche con righe non contigue', () => {
  const items = [item('a', '2026-11-01', 120), item('b', '2025-11-02', 999), item('c', '2026-11-08', 230)];
  const original = structuredClone(items);
  assert.deepEqual([...expenseMonths(items)], [
    ['2026-11', { count: 2, total: 350 }], ['2025-11', { count: 1, total: 999 }],
  ]);
  assert.deepEqual(items, original);
  assert.equal(expenseMonths([]).size, 0);
});

test('riepiloghi mensili: conteggi e totali includono solo i risultati filtrati', () => {
  const items = [item('a', '2026-11-01', 100), item('b', '2026-11-02', 200, 'Latte'), item('c', '2026-10-01', 300)];
  const results = searchAndSort(items, 'pane', 'amount-desc');
  assert.deepEqual([...expenseMonths(results)], [
    ['2026-10', { count: 1, total: 300 }], ['2026-11', { count: 1, total: 100 }],
  ]);
  assert.deepEqual(results.map((entry) => entry.key), ['c', 'a']);
});

test('ultimi mesi: sempre cinque, mesi vuoti compresi, senza quello in corso né i futuri', () => {
  const items = [item('a', '2026-10-31', 100), item('b', '2026-12-01', 200), item('c', '2026-12-31', 300), item('d', '2027-01-09', 50), item('e', '2027-02-01', 900)];
  const expected = [{ month: '2026-08', total: 0 }, { month: '2026-09', total: 0 }, { month: '2026-10', total: 100 }, { month: '2026-11', total: 0 }, { month: '2026-12', total: 500 }];
  assert.deepEqual(recentMonths(items, '2027-01'), expected);
  assert.deepEqual(recentMonths([...items].reverse(), '2027-01'), expected);
  // An older month counts nothing.
  assert.deepEqual(recentMonths([item('z', '2026-01-01', 1), ...items], '2027-01'), expected);
  assert.equal(recentMonths(items, '2026-10'), null);
  assert.equal(recentMonths([], '2027-01'), null);
});

test('ultimi mesi: spese solo più vecchie, il loro ultimo mese è il primo', () => {
  assert.deepEqual(recentMonths([item('a', '2025-03-01', 100), item('b', '2025-02-01', 900), item('c', '2025-03-09', 50)], '2027-01'), [{ month: '2025-03', total: 150 },
    ...['2026-09', '2026-10', '2026-11', '2026-12'].map((month) => ({ month, total: 0 }))]);
});

test('distanza tra mesi: attraversa l’anno in entrambe le direzioni', () => {
  assert.equal(monthsBetween('2027-01', '2026-12'), -1);
  assert.equal(monthsBetween('2027-01', '2025-11'), -14);
  assert.equal(monthsBetween('2026-12', '2027-01'), 1);
  assert.equal(monthsBetween('2027-01', '2027-01'), 0);
});
