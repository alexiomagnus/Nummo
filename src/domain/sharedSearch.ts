// The month, search and filters of one group's screen (SharedGroupDetail), as those of Uscite → Spese. Pure.
import { monthOf, type Month } from './funds.ts';
import { searchKey, type SortOption } from './history.ts';
import type { SharedEntry } from './sharedExpense.ts';

export const sharedKinds = ['all', 'expense', 'settlement'] as const;
export type SharedKind = (typeof sharedKinds)[number];
// `null` = whatever payer or category. `titleOf` names a repayment, which has no description, in the language of the interface.
export type SharedQuery = Readonly<{ month: Month; search: string; kind: SharedKind; payerId: string | null; categoryId: string | null; sort: SortOption }>;

export function sharedMonths(entries: readonly SharedEntry[], today: string): { first: Month; last: Month } {
  const months = [monthOf(today), ...entries.map((entry) => monthOf(entry.date))];
  return { first: months.reduce((a, b) => (b < a ? b : a)), last: months.reduce((a, b) => (b > a ? b : a)) };
}

// `rows`: what the list shows; a search looks through every month. `monthTotal`: the expenses of the month with the same filters,
// whatever the search says. `total`: the expenses among the rows. Repayments are money given back, never spending.
export function searchShared<T extends SharedEntry>(entries: readonly T[], query: SharedQuery, titleOf: (entry: T) => string): { rows: T[]; monthTotal: number; total: number } {
  const words = searchKey(query.search).split(' ').filter(Boolean);
  const kept = entries.filter((entry) => (query.kind === 'all' || entry.kind === query.kind)
    && (query.payerId === null || entry.payer_id === query.payerId) && (query.categoryId === null || entry.category_id === query.categoryId));
  const inMonth = kept.filter((entry) => monthOf(entry.date) === query.month);
  const found = words.length === 0 ? inMonth : kept.filter((entry) => { const key = searchKey(titleOf(entry)); return words.every((word) => key.includes(word)); });
  const newest = (a: T, b: T) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id);
  const compare: Record<SortOption, (a: T, b: T) => number> = {
    'date-desc': newest,
    'date-asc': (a, b) => newest(b, a),
    'amount-desc': (a, b) => b.amount_minor - a.amount_minor || newest(a, b),
    'amount-asc': (a, b) => a.amount_minor - b.amount_minor || newest(a, b),
  };
  return { rows: [...found].sort(compare[query.sort]), monthTotal: spent(inMonth), total: spent(found) };
}
const spent = (entries: readonly SharedEntry[]) => entries.reduce((sum, entry) => sum + (entry.kind === 'expense' ? entry.amount_minor : 0), 0);
