// Trips (pure): a journey with its own currency. Its expenses are ordinary ones of the archive that name it (`trip_id`), so they count in
// Uscite, Analisi and Fondi like the others; the trip only gathers them and shows them in its currency.
// `rate` is where new expenses start from (exchange.ts, services/exchangeRate.ts): each expense keeps its own, and changing the trip's moves none of them.
// Deleting a trip never touches its expenses: they are left naming a trip that is gone, which counts as none.
import { isCurrency, type Currency } from './currency.ts';
import { isUtcTimestamp, isUuid } from './contract.ts';
import { fromHome, isRate, toHome, type OriginalAmount } from './exchange.ts';
import { expensePolicy, isValidDate } from './policy.ts';
import { normalizeDescription } from './expense.ts';
import { addDays } from './history.ts';

export const tripPolicy = { maxNameLength: 40, maxDate: '2099-12-31' } as const;

export const daysBetween = (from: string, to: string): number => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

export type TripData = Readonly<{
  // What is shown: the name given by the user or, without one, the country in the language of that moment.
  name: string;
  // ISO code of the destination (country.ts). Absent on trips written before the list.
  country?: string;
  currency: Currency;
  start_date: string;
  // null: open until it is concluded.
  end_date: string | null;
  // "1" when the currency is the archive's.
  rate: string;
  // The rate was written by hand (cash changed at a known rate): new expenses use it as it is. Absent: they take the one of the day,
  // and `rate` only when that is unknown.
  fixed_rate?: true;
  archived: boolean;
}>;
export type Trip = Readonly<TripData & { id: string; created_at: string }>;
export type SyncedTrip = Trip & { revision: number; updated_at: string };

const tripDate = (value: unknown): value is string => typeof value === 'string' && isValidDate(value) && value >= expensePolicy.minDate && value <= tripPolicy.maxDate;

export function tripNameError(name: string): string | null {
  const text = normalizeDescription(name);
  return !text ? 'Scegli la destinazione.' : Array.from(text).length > tripPolicy.maxNameLength ? `Usa al massimo ${tripPolicy.maxNameLength} caratteri.` : null;
}
export function parseTripData(value: unknown): TripData | null {
  const v = value as Partial<TripData> | null;
  return v && typeof v === 'object' && typeof v.name === 'string' && normalizeDescription(v.name) === v.name && !tripNameError(v.name) && isCurrency(v.currency)
    && (v.country === undefined || (typeof v.country === 'string' && /^[A-Z]{2}$/.test(v.country))) && tripDate(v.start_date) && (v.end_date === null || (tripDate(v.end_date) && v.end_date >= v.start_date)) && isRate(v.rate) && (v.fixed_rate === undefined || v.fixed_rate === true) && typeof v.archived === 'boolean'
    ? tripFields(v as TripData) : null;
}
export function parseTrip(value: unknown): Trip | null {
  const data = parseTripData(value);
  const v = value as Partial<Trip>;
  return data && isUuid(v.id) && isUtcTimestamp(v.created_at) ? { ...data, id: v.id, created_at: v.created_at } : null;
}
export function parseSyncedTrip(value: unknown): SyncedTrip | null {
  const trip = parseTrip(value);
  const v = value as Partial<SyncedTrip>;
  return trip && isUtcTimestamp(v.updated_at) && Number.isSafeInteger(v.revision) && v.revision! >= 1 ? { ...trip, revision: v.revision!, updated_at: v.updated_at } : null;
}
export const tripFields = (trip: TripData): TripData => ({ name: trip.name, ...(trip.country ? { country: trip.country } : {}), currency: trip.currency, start_date: trip.start_date, end_date: trip.end_date, rate: trip.rate, ...(trip.fixed_rate ? { fixed_rate: true as const } : {}), archived: trip.archived });
const keys = ['name', 'country', 'currency', 'start_date', 'end_date', 'rate', 'fixed_rate', 'archived'] as const;
export const sameTripData = (a: TripData, b: TripData): boolean => keys.every((key) => a[key] === b[key]);
export const sameTrip = (a: Trip, b: Trip): boolean => a.created_at === b.created_at && sameTripData(a, b);

export const tripCurrencyLocked = 'La valuta di un viaggio con spese non si può cambiare.';
// Checked by both stores inside their transaction. `used`: some expense names the trip.
export function checkTrip(data: TripData, saved: TripData | null, used: boolean): TripData {
  const parsed = parseTripData(data);
  if (!parsed) throw new Error('Viaggio non valido.');
  if (saved && saved.currency !== parsed.currency && used) throw new Error(tripCurrencyLocked);
  return parsed;
}

const dayNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / 86_400_000;
export type TripPhase = Readonly<{ kind: 'archived' | 'open' | 'ended' }> | Readonly<{ kind: 'future' | 'ongoing'; days: number }>;
// `days`: until it begins, or after today until its last day (0 on the last day).
export function tripPhase(trip: TripData, today: string): TripPhase {
  if (trip.archived) return { kind: 'archived' };
  if (trip.start_date > today) return { kind: 'future', days: dayNumber(trip.start_date) - dayNumber(today) };
  if (trip.end_date === null) return { kind: 'open' };
  return trip.end_date < today ? { kind: 'ended' } : { kind: 'ongoing', days: dayNumber(trip.end_date) - dayNumber(today) };
}
export const isUnderway = (trip: TripData, today: string): boolean => ['open', 'ongoing'].includes(tripPhase(trip, today).kind);

// Under way today. First those with an end date (an open one is often a second home or a long stay), then the ones begun last.
export function tripsUnderway<T extends Trip>(trips: readonly T[], today: string): T[] {
  return trips.filter((trip) => isUnderway(trip, today)).sort((a, b) => Number(a.end_date === null) - Number(b.end_date === null)
    || b.start_date.localeCompare(a.start_date) || a.id.localeCompare(b.id));
}
// The trip a new expense belongs to by itself.
export const currentTrip = <T extends Trip>(trips: readonly T[], today: string): T | null => tripsUnderway(trips, today)[0] ?? null;
// Under way first, then the next to begin, then the ended ones from the latest; the archived ones, from the latest, are a list of their own.
export function sortTrips<T extends Trip>(trips: readonly T[], today: string): { active: T[]; archived: T[] } {
  const rank = (trip: T) => { const { kind } = tripPhase(trip, today); return kind === 'ended' ? 2 : kind === 'future' ? 1 : 0; };
  const latest = (a: T, b: T) => b.start_date.localeCompare(a.start_date) || a.id.localeCompare(b.id);
  return { active: trips.filter((trip) => !trip.archived).sort((a, b) => rank(a) - rank(b) || (rank(a) === 1 ? -latest(a, b) : latest(a, b))), archived: trips.filter((trip) => trip.archived).sort(latest) };
}

type Spent = Readonly<{ amount_minor: number; original?: OriginalAmount }>;
// Whether it was paid in the currency of the trip; otherwise it was paid in the archive's.
export const paidLocally = (expense: Spent, trip: Pick<TripData, 'currency'>): boolean => expense.original?.currency === trip.currency;
// What an expense is worth in the currency of its trip: what was paid there, or the archive's amount at the rate of the trip.
export function localAmount(expense: Spent, trip: Pick<TripData, 'currency' | 'rate'>, home: Currency): number {
  if (paidLocally(expense, trip)) return expense.original!.amount_minor;
  return trip.currency === home ? expense.amount_minor : fromHome(expense.amount_minor, trip.rate, trip.currency) ?? expensePolicy.maxAmountMinor;
}
// `atHome`: the part paid in the archive's currency, in that currency.
export function tripTotals(expenses: readonly Spent[], trip: Pick<TripData, 'currency' | 'rate'>, home: Currency): { local: number; home: number; atHome: number } {
  const totals = { local: 0, home: 0, atHome: 0 };
  for (const expense of expenses) {
    totals.local += localAmount(expense, trip, home);
    totals.home += expense.amount_minor;
    if (trip.currency !== home && !paidLocally(expense, trip)) totals.atHome += expense.amount_minor;
  }
  return totals;
}

// An amount typed in the currency of a trip, as the fields of an expense. Null when it is beyond the largest amount.
export function paidAbroad(amountMinor: number, currency: Currency, rate: string, home: Currency): { amount_minor: number; currency: Currency; original?: OriginalAmount } | null {
  if (currency === home) return { amount_minor: amountMinor, currency: home };
  const amount_minor = toHome(amountMinor, rate, home);
  return amount_minor === null ? null : { amount_minor, currency: home, original: { currency, amount_minor: amountMinor, rate } };
}

// What a trip cost day by day, for its trend: from its start, or from what was paid before leaving, to its end or today, whichever comes
// first, or to the last expense if later. Days without expenses count as zero.
export function tripDays(paid: readonly Readonly<{ date: string; amount_minor: number }>[], trip: Pick<TripData, 'start_date' | 'end_date'>, today: string): { date: string; total: number }[] {
  if (paid.length === 0) return [];
  const totals = new Map<string, number>();
  for (const { date, amount_minor } of paid) totals.set(date, (totals.get(date) ?? 0) + amount_minor);
  const dates = [...totals.keys()].sort();
  const reached = trip.end_date && trip.end_date < today ? trip.end_date : today;
  const started = trip.start_date <= reached;
  const from = started && trip.start_date < dates[0]! ? trip.start_date : dates[0]!;
  const until = started && reached > dates.at(-1)! ? reached : dates.at(-1)!;
  const days: { date: string; total: number }[] = [];
  for (let date = from; date <= until; date = addDays(date, 1)) days.push({ date, total: totals.get(date) ?? 0 });
  return days;
}
