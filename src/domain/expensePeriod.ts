import { addMonths, type Month } from './funds.ts';
import { addDays } from './history.ts';

// The stretch of time Uscite → Spese shows and searches (26 December, on request: a search went through every month): the week, the
// month or the calendar year that holds the day reached with the arrows, as in Analisi.
export const expensePeriods = ['week', 'month', 'year'] as const;
export type ExpensePeriod = (typeof expensePeriods)[number];
export const expensePeriodLabels: Record<ExpensePeriod, string> = { week: 'Settimana', month: 'Mese', year: 'Anno' };

type DateSpan = Readonly<{ from: string; to: string }>;
const monthEnd = (month: Month) => addDays(`${addMonths(month, 1)}-01`, -1);

// Both ends included. Weeks run from Monday to Sunday.
export function periodSpan(period: ExpensePeriod, day: string): DateSpan {
  if (period === 'year') return { from: `${day.slice(0, 4)}-01-01`, to: `${day.slice(0, 4)}-12-31` };
  if (period === 'month') return { from: `${day.slice(0, 7)}-01`, to: monthEnd(day.slice(0, 7)) };
  const from = addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));
  return { from, to: addDays(from, 6) };
}

// The day the arrows lead to, kept within the months that hold data (`limits`) and never past today's week or year unless
// there is data later; null when there is nothing that way.
export function stepPeriod(period: Exclude<ExpensePeriod, 'month'>, day: string, by: -1 | 1, limits: Readonly<{ first: Month; last: Month }>, today: string): string | null {
  const span = periodSpan(period, day);
  const first = `${limits.first}-01`;
  const last = limits.last > today.slice(0, 7) ? monthEnd(limits.last) : today;
  if (by < 0 ? span.from <= first : span.to >= last) return null;
  const next = period === 'week' ? addDays(span.from, by * 7) : `${addMonths(day.slice(0, 7), by * 12)}-01`;
  return next < first ? first : next > last ? last : next;
}

// The day a month opens on: today in the current one, else its last day (the week shown is then the latest of that month).
export const dayInMonth = (month: Month, today: string): string => (month === today.slice(0, 7) ? today : monthEnd(month));
