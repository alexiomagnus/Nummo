import { expandOccurrences, forecastOccurrences, type ExpenseEntry, type Renewal } from './history.ts';
import { priceAt } from './pricing.ts';
import { addMonths, monthBounds, monthOf, type Month } from './funds.ts';

// Months the bar can reach: from the earliest month with an entry (or the current one) to the current month, or to a year
// ahead for the subscriptions (their renewals are forecast).
export function monthRange(entries: readonly ExpenseEntry[], today: string, ahead: boolean): { first: Month; last: Month } {
  const current = monthOf(today);
  const first = entries.reduce((earliest, entry) => { const month = monthOf(entry.expense_date); return month < earliest ? month : earliest; }, current);
  const latest = entries.reduce((value, entry) => { const month = monthOf(entry.expense_date); return month > value ? month : value; }, current);
  return { first, last: ahead ? addMonths(current, 12) : latest };
}

// Every payment of the subscriptions dated in a month (already due or still to come), by date. `previous` is the price of the
// payment before it, so a price change can be pointed out. The «Rinnovi del mese» card of Abbonamenti and its screen list these.
export function monthRenewals(entries: readonly ExpenseEntry[], month: Month, today: string): Renewal[] {
  const { from, to } = monthBounds(month);
  const series = entries.filter((entry) => entry.recurrence !== null);
  const byId = new Map(series.map((entry) => [entry.id, entry]));
  const due = expandOccurrences(series, to < today ? to : today);
  const planned = to > today ? forecastOccurrences(series, today, to) : [];
  return [...due, ...planned].filter((item) => item.date >= from && item.date <= to)
    .map((occurrence) => {
      const entry = byId.get(occurrence.expenseId)!;
      return { occurrence, previous: priceAt(entry.amount_minor, entry.price_changes ?? [], occurrence.index - 1) };
    })
    .sort((a, b) => a.occurrence.date.localeCompare(b.occurrence.date) || a.occurrence.key.localeCompare(b.occurrence.key));
}
