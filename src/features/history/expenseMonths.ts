import type { Occurrence } from '../../domain/history.ts';
import type { Month } from '../../domain/funds.ts';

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

// The latest month with expenses before `before`: what Uscite and Analisi show while the current month is still empty.
export function lastSpendingMonth(items: readonly Occurrence[], before: Month): SpendingMonth | null {
  let month = '', total = 0;
  for (const item of items) {
    const key = item.date.slice(0, 7);
    if (key >= before || key < month) continue;
    if (key > month) { month = key; total = 0; }
    total += item.amount_minor;
  }
  return month ? { month, total } : null;
}

// Whole months from one to the other, negative going back.
export function monthsBetween(from: Month, to: Month): number {
  const index = (month: Month) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5));
  return index(to) - index(from);
}
