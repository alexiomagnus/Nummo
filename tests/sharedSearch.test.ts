import assert from 'node:assert/strict';
import test from 'node:test';
import type { SharedEntry } from '../src/domain/sharedExpense.ts';
import { searchShared, sharedMonths, type SharedQuery } from '../src/domain/sharedSearch.ts';
import { repaymentText } from '../src/features/shared/sharedText.ts';

const entry = (id: string, date: string, amount: number, over: Partial<SharedEntry> = {}): SharedEntry => ({
  id, group_id: 'g', kind: 'expense', amount_minor: amount, date, description: id, payer_id: 'me', shares: [], category_id: null, fund_id: null,
  created_at: `${date}T10:00:00.000Z`, ...over });
const entries = [
  entry('Caffè al bar', '2026-12-26', 300, { category_id: 'food' }),
  entry('Affitto', '2026-12-01', 60000, { payer_id: 'leo' }),
  entry('back', '2026-12-26', 500, { kind: 'settlement', description: '', payer_id: 'leo', created_at: '2026-12-26T12:00:00.000Z' }),
  entry('Bar in centro', '2026-10-05', 900, { category_id: 'food' }),
];
const all: SharedQuery = { month: '2026-12', search: '', kind: 'all', payerId: null, categoryId: null, sort: 'date-desc' };
const run = (query: Partial<SharedQuery>) => {
  const { rows, monthTotal, total } = searchShared(entries, { ...all, ...query }, (e) => e.kind === 'settlement' ? 'Rimborso' : e.description);
  return { ids: rows.map((e) => e.id), monthTotal, total };
};

test('a month of a group lists everything and adds up only the expenses', () => {
  assert.deepEqual(run({}), { ids: ['back', 'Caffè al bar', 'Affitto'], monthTotal: 60300, total: 60300 });
  assert.deepEqual(run({ month: '2026-11' }), { ids: [], monthTotal: 0, total: 0 });
});

test('a search in a group crosses the months, ignores accents and finds repayments by their name', () => {
  assert.deepEqual(run({ search: ' BAR ' }), { ids: ['Caffè al bar', 'Bar in centro'], monthTotal: 60300, total: 1200 });
  assert.deepEqual(run({ search: 'caffe' }).ids, ['Caffè al bar']);
  assert.deepEqual(run({ search: 'rimb' }), { ids: ['back'], monthTotal: 60300, total: 0 });
});

test('the filters of a group narrow the rows and the month total together', () => {
  assert.deepEqual(run({ kind: 'settlement' }), { ids: ['back'], monthTotal: 0, total: 0 });
  assert.deepEqual(run({ payerId: 'leo' }), { ids: ['back', 'Affitto'], monthTotal: 60000, total: 60000 });
  assert.deepEqual(run({ categoryId: 'food' }), { ids: ['Caffè al bar'], monthTotal: 300, total: 300 });
  assert.deepEqual(run({ sort: 'amount-asc' }).ids, ['Caffè al bar', 'back', 'Affitto']);
  assert.deepEqual(run({ sort: 'date-asc' }).ids, ['Affitto', 'Caffè al bar', 'back']);
});

test('the months of a group go from its first entry to today, or to a later entry', () => {
  assert.deepEqual(sharedMonths(entries, '2026-12-26'), { first: '2026-10', last: '2026-12' });
  assert.deepEqual(sharedMonths([], '2026-12-26'), { first: '2026-12', last: '2026-12' });
});

test("rimborso in elenco: l'altra persona e il verso dei soldi", () => {
  const group = { self_id: 'me', people: [{ id: 'a', name: 'Emma' }, { id: 'b', name: 'Leo' }] } as unknown as Parameters<typeof repaymentText>[0];
  const t = ((text: string, values: Record<string, string> = {}) => text.replace('{p0}', values.p0 ?? '')) as Parameters<typeof repaymentText>[2];
  const way = (from: string, to: string) => repaymentText(group, { payer_id: from, shares: [{ person_id: to, amount_minor: 100 }] }, t);
  assert.deepEqual(way('a', 'me'), { person: 'Emma', label: 'Ti ha rimborsato', way: 'received' });
  assert.deepEqual(way('me', 'b'), { person: 'Leo', label: 'Rimborso dato', way: 'given' });
  assert.deepEqual(way('a', 'b'), { person: 'Emma', label: 'Ha rimborsato Leo', way: 'others' });
});
