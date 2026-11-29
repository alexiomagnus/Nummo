import type { ExpenseEntry } from './history.ts';
import { addMonths, monthOf, type Month } from './funds.ts';

// Months the bar can reach: from the earliest month with an entry (or the current one) to the current month, or to a year
// ahead for the subscriptions (their renewals are forecast).
export function monthRange(entries: readonly ExpenseEntry[], today: string, ahead: boolean): { first: Month; last: Month } {
  const current = monthOf(today);
  const first = entries.reduce((earliest, entry) => { const month = monthOf(entry.expense_date); return month < earliest ? month : earliest; }, current);
  const latest = entries.reduce((value, entry) => { const month = monthOf(entry.expense_date); return month > value ? month : value; }, current);
  return { first, last: ahead ? addMonths(current, 12) : latest };
}
