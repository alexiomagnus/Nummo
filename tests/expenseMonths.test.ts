import assert from 'node:assert/strict';
import { test } from 'node:test';
import { searchAndSort, type Occurrence } from '../src/domain/history.ts';
import { expenseMonths, lastSpendingMonth, monthsBetween } from '../src/features/history/expenseMonths.ts';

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

test('ultimo mese con spese: salta i mesi vuoti, ignora il mese in corso e quelli futuri', () => {
  const items = [item('a', '2026-10-31', 100), item('b', '2026-12-01', 200), item('c', '2026-12-31', 300), item('d', '2027-02-01', 900)];
  assert.deepEqual(lastSpendingMonth(items, '2027-01'), { month: '2026-12', total: 500 });
  assert.deepEqual(lastSpendingMonth([...items].reverse(), '2027-01'), { month: '2026-12', total: 500 });
  assert.equal(lastSpendingMonth(items, '2026-12')?.month, '2026-10');
  assert.equal(lastSpendingMonth(items, '2026-10'), null);
  assert.equal(lastSpendingMonth([], '2027-01'), null);
});

test('distanza tra mesi: attraversa l’anno in entrambe le direzioni', () => {
  assert.equal(monthsBetween('2027-01', '2026-12'), -1);
  assert.equal(monthsBetween('2027-01', '2025-11'), -14);
  assert.equal(monthsBetween('2026-12', '2027-01'), 1);
  assert.equal(monthsBetween('2027-01', '2027-01'), 0);
});
