import type { Occurrence } from '../../domain/history.ts';
import { addMonths, type Month } from '../../domain/funds.ts';

// Summarise the filtered results once, using civil month keys rather than formatted labels.
export function expenseMonths(items: readonly Occurrence[]): Map<string, { count: number; total: number }> {
  const months = new Map<string, { count: number; total: number }>();
  for (const item of items) {
    const key = item.date.slice(0, 7);
    const summary = months.get(key) ?? { count: 0, total: 0 };
    summary.count++;
    summary.total += item.amount_minor;
    months.set(key, summary);
  }
  return months;
}

export type SpendingMonth = { month: Month; total: number };

// What Uscite and Analisi show while the current month is still empty: always the `count` months before it, oldest first, the empty ones too (on
// request). When the latest expenses are older than that, their month takes the place of the first. Null without any.
export function recentMonths(items: readonly Occurrence[], before: Month, count = 5): SpendingMonth[] | null {
  const totals = new Map<Month, number>();
  for (const item of items) {
    const key = item.date.slice(0, 7);
    if (key < before) totals.set(key, (totals.get(key) ?? 0) + item.amount_minor);
  }
  if (totals.size === 0) return null;
  const months = Array.from({ length: count }, (_, index) => addMonths(before, index - count)).map((month) => ({ month, total: totals.get(month) ?? 0 }));
  if (months.some(({ month }) => totals.has(month))) return months;
  const last = [...totals.keys()].reduce((a, b) => (a > b ? a : b));
  return [{ month: last, total: totals.get(last)! }, ...months.slice(1)];
}

// Whole months from one to the other, negative going back.
export function monthsBetween(from: Month, to: Month): number {
  const index = (month: Month) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5));
  return index(to) - index(from);
}
