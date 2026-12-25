import { nextRenewal } from './pricing.ts';
import { recurrenceAt, scheduleDateAt, switchFrequency, type CalendarChange, type Recurrence } from './recurrence.ts';
import { setStatus, statusChangeProblem, type StatusChange } from './subscription.ts';
import { paymentStart } from './trial.ts';

// Reactivating a cancelled series on a chosen day (29 November, on request: it often resumes weeks later on another day).
// `restart` makes the chosen day the first payment of a new calendar (same frequency, same prices, same history); without it the
// series resumes on its original calendar from the day after. Both are stored as the usual status and calendar changes, so
// the Rules and the backup format are untouched. `calendar_changes` is present only when the series has one: records of schema 1
// and 2 do not admit the field, not even empty (an empty one made every "Come prima" fail until 25 December).
export type ReactivationSource = Readonly<{
  expense_date: string; recurrence: Recurrence | null; first_payment_date?: string;
  status_changes?: readonly StatusChange[]; calendar_changes?: readonly CalendarChange[];
}>;
export type ReactivationResult =
  | { ok: true; status_changes: StatusChange[]; calendar_changes?: readonly CalendarChange[]; schema_version?: 3 }
  | { ok: false; error: 'before-last' | 'too-many' | 'calendar' };

const dayBefore = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

// Oldest day that can be chosen: the day of the last change for the original calendar; the day after it to restart (payments
// of the new calendar start the day the series was cancelled, which that cancellation already counted).
export function reactivationMinDate(source: ReactivationSource, restart: boolean): string {
  const last = source.status_changes?.[source.status_changes.length - 1]?.date ?? source.expense_date;
  if (!restart) return last;
  return new Date(Date.parse(`${last}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
}

export function applyReactivation(source: ReactivationSource, date: string, restart: boolean): ReactivationResult {
  const changes = source.status_changes ?? [];
  const calendar = source.calendar_changes ?? [];
  const unchanged = calendar.length ? { calendar_changes: calendar } : {};
  if (!restart || !source.recurrence) {
    const status = setStatus(changes, 'active', date);
    return status ? { ok: true, status_changes: status, ...unchanged } : { ok: false, error: statusChangeProblem(changes, 'active', date) ?? 'too-many' };
  }
  if (date < reactivationMinDate(source, true)) return { ok: false, error: 'before-last' };
  // Active from the day before: the payment of `date` itself is the first of the new calendar and is counted.
  const status = setStatus(changes, 'active', dayBefore(date));
  if (!status) return { ok: false, error: statusChangeProblem(changes, 'active', dayBefore(date)) ?? 'too-many' };
  const start = paymentStart(source);
  const index = nextRenewal(start, source.recurrence, dayBefore(date), calendar)?.index;
  if (index === undefined) return { ok: false, error: 'calendar' };
  if (index === 0 || scheduleDateAt(start, source.recurrence, calendar, index) === date) return { ok: true, status_changes: status, ...unchanged };
  const next = switchFrequency(calendar, index, recurrenceAt(source.recurrence, calendar, index), date);
  return next ? { ok: true, status_changes: status, calendar_changes: next, schema_version: 3 } : { ok: false, error: 'too-many' };
}
