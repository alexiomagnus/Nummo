import { isInTrial, paymentStart } from './trial.ts';
import type { Category } from './category.ts';
import { nextRenewal, priceAt, type PriceChange } from './pricing.ts';
import { maxOccurrences, recurrenceAt, scheduleDates, type CalendarChange, type Recurrence } from './recurrence.ts';
import { currentStatus, nextPaidRenewal, statusAt, type StatusChange, type SubscriptionStatus } from './subscription.ts';

// Structural subset of a stored expense, so the domain does not depend on storage.
export type ExpenseEntry = Readonly<{
  id: string; amount_minor: number; description: string; category_id: string | null;
  expense_date: string; recurrence: Recurrence | null; created_at: string;
  // Absent on expenses saved before price schedules existed.
  price_changes?: readonly PriceChange[];
  first_payment_date?: string;
  // Absent on expenses saved before subscription statuses existed (= always active).
  status_changes?: readonly StatusChange[];
  // Absent or null = no fund.
  fund_id?: string | null;
  // Absent on series that never changed frequency (the original calendar).
  calendar_changes?: readonly CalendarChange[];
  // Payments removed by hand (numbers of the occurrence, which never change): absent or empty = none.
  skipped_payments?: readonly number[];
}>;
export type Occurrence = Readonly<{
  // `index`: number of the occurrence in its series (0 for a one-off expense), the one prices and removed payments refer to.
  key: string; expenseId: string; index: number; date: string; amount_minor: number;
  description: string; category_id: string | null; fund_id?: string | null; recurrence: Recurrence | null;
  // When the expense was saved: orders the payments of the same day.
  created_at: string;
}>;

function toOccurrence(entry: ExpenseEntry, date: string, index: number): Occurrence {
  return {
    key: `${entry.id}:${date}`, expenseId: entry.id, index, date, amount_minor: priceAt(entry.amount_minor, entry.price_changes ?? [], index),
    description: entry.description, category_id: entry.category_id, fund_id: entry.fund_id ?? null,
    recurrence: entry.recurrence ? recurrenceAt(entry.recurrence, entry.calendar_changes ?? [], index) : null,
    created_at: entry.created_at,
  };
}

// A legacy series has already paid occurrence 0 at creation. A trial has not: its first billing slot also obeys status changes.
// A payment removed by hand (`skipped_payments`) never counts.
// Same answer as `statusAt` for each occurrence, in linear time over the whole series (22 November: up to 5000 occurrences,
// 1000 status changes and 1000 removed payments, a quadratic scan cost ~50 ms per series). The schedule dates are increasing
// (a frequency switch restarts after the previous occurrence), so the status cursor only moves forward; a date going back
// (never produced by the calendar) falls back to the plain scan.
function paidChecker(entry: ExpenseEntry): (date: string, index: number) => boolean {
  const skipped = new Set(entry.skipped_payments ?? []);
  const changes = entry.status_changes ?? [];
  let next = 0;
  let status: SubscriptionStatus = 'active';
  let last = '';
  return (date, index) => {
    if (skipped.has(index)) return false;
    if (index === 0 && !entry.first_payment_date) return true;
    if (date < last) return statusAt(changes, date) === 'active';
    last = date;
    while (next < changes.length && changes[next]!.date < date) status = changes[next++]!.status;
    return status === 'active';
  };
}

// A recurring expense counts once per paid occurrence up to today, at the price it had on that occurrence;
// future ones are not spending yet (see forecastOccurrences).
export function expandOccurrences(entries: readonly ExpenseEntry[], today: string): Occurrence[] {
  return entries.flatMap((entry) => {
    const dates = entry.recurrence ? scheduleDates(paymentStart(entry), entry.recurrence, entry.calendar_changes ?? [], today) : [entry.expense_date];
    const paid = paidChecker(entry);
    return dates.flatMap((date, index) => (date <= today && paid(date, index) ? [toOccurrence(entry, date, index)] : []));
  });
}

// Planned (not yet paid) occurrences after `today` up to `until` inclusive, with their scheduled price.
export function forecastOccurrences(entries: readonly ExpenseEntry[], today: string, until: string): Occurrence[] {
  return entries.flatMap((entry) => {
    if (!entry.recurrence) return [];
    const dates = scheduleDates(paymentStart(entry), entry.recurrence, entry.calendar_changes ?? [], until);
    const paid = paidChecker(entry);
    return dates.flatMap((date, index) => (date > today && paid(date, index) ? [toOccurrence(entry, date, index)] : []));
  });
}

// The next renewal of every active recurring expense, soonest first; with `until`, only those due by that day
// (inclusive). `previous` is the price of the occurrence before it, so a scheduled change can be pointed out.
export type Renewal = Readonly<{ occurrence: Occurrence; previous: number }>;
export function upcomingRenewals(entries: readonly ExpenseEntry[], today: string, until?: string): Renewal[] {
  return entries.flatMap((entry) => {
    const next = nextPaidRenewal(paymentStart(entry), entry.recurrence, entry.status_changes ?? [], today, entry.calendar_changes ?? []);
    if (!next || (until !== undefined && next.date > until)) return [];
    const changes = entry.price_changes ?? [];
    return [{ occurrence: toOccurrence(entry, next.date, next.index), previous: priceAt(entry.amount_minor, changes, next.index - 1) }];
  }).sort((a, b) => a.occurrence.date.localeCompare(b.occurrence.date) || a.occurrence.key.localeCompare(b.occurrence.key));
}

// ---- Subscriptions (recurring series) ----

export type SubscriptionSummary = Readonly<{
  entry: ExpenseEntry; status: SubscriptionStatus; inTrial: boolean;
  // Price of the next paid renewal; for cancelled series, the price of the next calendar slot.
  amount_minor: number;
  // Frequency in force for the next calendar slot (the last one after a frequency change); null for one-off expenses.
  frequency: Recurrence | null;
  next: { index: number; date: string } | null;
  // Paid occurrences up to today, newest first; `total` is exactly their sum (same figures as the dashboard).
  payments: Occurrence[]; total: number;
}>;

export function subscriptionSummary(entry: ExpenseEntry, today: string): SubscriptionSummary {
  const payments = expandOccurrences([entry], today).reverse();
  const changes = entry.status_changes ?? [];
  const slot = nextRenewal(paymentStart(entry), entry.recurrence, today, entry.calendar_changes ?? []);
  return {
    entry, status: currentStatus(changes), inTrial: currentStatus(changes) === 'active' && isInTrial(entry, today), next: nextPaidRenewal(paymentStart(entry), entry.recurrence, changes, today, entry.calendar_changes ?? []),
    frequency: entry.recurrence ? recurrenceAt(entry.recurrence, entry.calendar_changes ?? [], slot?.index ?? maxOccurrences) : null,
    amount_minor: slot ? priceAt(entry.amount_minor, entry.price_changes ?? [], slot.index) : entry.amount_minor,
    payments, total: payments.reduce((sum, item) => sum + item.amount_minor, 0),
  };
}

const statusOrder: Record<SubscriptionStatus, number> = { active: 0, cancelled: 1 };
// Active first (soonest renewal first), then cancelled; alphabetical within a group.
export function subscriptionSummaries(entries: readonly ExpenseEntry[], today: string): SubscriptionSummary[] {
  return entries.filter((entry) => entry.recurrence !== null).map((entry) => subscriptionSummary(entry, today))
    .sort((a, b) => statusOrder[a.status] - statusOrder[b.status] || (a.next?.date ?? '').localeCompare(b.next?.date ?? '')
      || a.entry.description.localeCompare(b.entry.description) || a.entry.id.localeCompare(b.entry.id));
}

// Payments (up to `today`) that a new status schedule takes out of the history: the preview of a pause or cancellation
// dated in the past. Same occurrence rules as `expandOccurrences`, so the figures match what the lists will show.
export function paymentsRemoved(entry: ExpenseEntry, next: readonly StatusChange[], today: string): Occurrence[] {
  const kept = new Set(expandOccurrences([{ ...entry, status_changes: next }], today).map((item) => item.key));
  return expandOccurrences([entry], today).filter((item) => !kept.has(item.key));
}

// Order of the subscriptions list (the "Ordina" field of the phones' filters panel, 28 November, on request): by next renewal (the
// default, the order `subscriptionSummaries` already gives), by the price of the next renewal, or by name. Active series always
// come before cancelled ones (their "next renewal" is only a calendar slot); the sort is stable.
export const subscriptionSortOptions = ['renewal', 'amount-desc', 'amount-asc', 'name'] as const;
export type SubscriptionSort = (typeof subscriptionSortOptions)[number];
export const subscriptionSortLabels: Record<SubscriptionSort, string> = {
  renewal: 'Rinnovo', 'amount-desc': 'Importo alto', 'amount-asc': 'Importo basso', name: 'Nome',
};
export function sortSubscriptions(items: readonly SubscriptionSummary[], sort: SubscriptionSort): SubscriptionSummary[] {
  if (sort === 'renewal') return [...items];
  const key = (a: SubscriptionSummary, b: SubscriptionSummary) => sort === 'amount-desc' ? b.amount_minor - a.amount_minor
    : sort === 'amount-asc' ? a.amount_minor - b.amount_minor : a.entry.description.localeCompare(b.entry.description);
  return [...items].sort((a, b) => statusOrder[a.status] - statusOrder[b.status] || key(a, b));
}

// Search over the series by name or merchant (same normalisation as the expense list); an empty query keeps every series.
export function searchSubscriptions(items: readonly SubscriptionSummary[], query: string, merchants?: ReadonlyMap<string, string>): SubscriptionSummary[] {
  const needle = searchKey(query);
  return needle ? items.filter((item) => [item.entry.description, merchants?.get(item.entry.id) ?? ''].some((text) => searchKey(text).includes(needle))) : [...items];
}

// Fund filter of the Spese and Analisi pages: every fund, the expenses without a fund, or one fund ID. Presentation only:
// nothing is stored, and a fund that no longer exists counts as "all".
export const allFunds = 'all';
export const noFund = 'none';
export function effectiveFundFilter(filter: string, fundIds: Iterable<string>): string {
  return filter === allFunds || filter === noFund || new Set(fundIds).has(filter) ? filter : allFunds;
}
// `known`: the saved funds. The expenses of a deleted one are without a fund.
export function matchesFund(item: Readonly<{ fund_id?: string | null }>, filter: string, known: ReadonlySet<string>): boolean {
  return filter === allFunds || (filter === noFund ? !item.fund_id || !known.has(item.fund_id) : item.fund_id === filter);
}
export function filterByFund<T extends Readonly<{ fund_id?: string | null }>>(items: readonly T[], filter: string, known: ReadonlySet<string>): readonly T[] {
  return filter === allFunds ? items : items.filter((item) => matchesFund(item, filter, known));
}

export function addDays(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export const sortOptions = ['date-desc', 'date-asc', 'amount-desc', 'amount-asc'] as const;
export type SortOption = (typeof sortOptions)[number];
export const sortLabels: Record<SortOption, string> = {
  'date-desc': 'Più recenti', 'date-asc': 'Meno recenti', 'amount-desc': 'Importo alto', 'amount-asc': 'Importo basso',
};

// Case- and accent-insensitive: "caffe" finds "Caffè".
export function searchKey(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('it').trim().replace(/\s+/gu, ' ');
}

// Normalising the names is nearly the whole cost of a search over a large archive: each expense keeps its key while it is in memory.
const nameKeys = new WeakMap<Occurrence, string>();
function nameKey(item: Occurrence): string {
  let key = nameKeys.get(item);
  if (key === undefined) { key = searchKey(item.description); nameKeys.set(item, key); }
  return key;
}

// Oldest first; on the same day, in the order the expenses were saved (the key, a random UUID, only settles an exact tie).
export const byDate = (a: Occurrence, b: Occurrence): number =>
  a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at) || a.key.localeCompare(b.key);

// Search by name and merchant (by expense ID). Every word of the query must appear in one or the other.
export function searchAndSort(items: readonly Occurrence[], query: string, sort: SortOption, merchants?: ReadonlyMap<string, string>): Occurrence[] {
  const words = searchKey(query).split(' ').filter(Boolean);
  // Few merchants, many expenses: each name is normalised once a search.
  const shops = new Map<string, string>();
  const shopKey = (name: string) => {
    let key = shops.get(name);
    if (key === undefined) { key = searchKey(name); shops.set(name, key); }
    return key;
  };
  const found = words.length ? items.filter((item) => {
    const shop = merchants?.get(item.expenseId);
    const text = shop ? `${nameKey(item)} ${shopKey(shop)}` : nameKey(item);
    return words.every((word) => text.includes(word));
  }) : [...items];
  const compare: Record<SortOption, (a: Occurrence, b: Occurrence) => number> = {
    'date-desc': (a, b) => byDate(b, a),
    'date-asc': byDate,
    'amount-desc': (a, b) => b.amount_minor - a.amount_minor || byDate(b, a),
    'amount-asc': (a, b) => a.amount_minor - b.amount_minor || byDate(b, a),
  };
  return found.sort(compare[sort]);
}

// ---- Dashboard aggregation ----

// `previous-month`, `quarter` and `year` (rolling 12 months) are legacy stored values (preferences read them as `month` and
// `calendar-year`); the picker offers `periodChoices`. The calendar periods
// (week, month, calendar year) can be stepped back and forth in Analisi (4 December, on request); the rolling ones cannot.
export const periods = ['week', 'month', 'calendar-year', 'quarter', 'year', 'previous-month'] as const;
export type Period = (typeof periods)[number];
export const periodChoices = ['week', 'month', 'calendar-year'] as const satisfies readonly Period[];
export const periodLabels: Record<Period, string> = { week: 'Settimana', month: 'Mese', 'calendar-year': 'Anno', 'previous-month': 'Mese scorso', quarter: 'Ultimi 3 mesi', year: 'Ultimi 12 mesi' };
export const isSteppablePeriod = (period: Period): boolean => period === 'week' || period === 'month' || period === 'calendar-year';

type Bucket = Readonly<{ key: string; label: string; from: string; to: string }>;
const monthNames = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
const pad = (value: number) => String(value).padStart(2, '0');

// Daily buckets for a week (Monday to Sunday) or a month; monthly ones for a calendar year and for the rolling windows, which end
// with the current month. `offset` steps the steppable periods back (negative) from the one that holds `today`; the others ignore it.
export function bucketsFor(period: Period, today: string, offset = 0): Bucket[] {
  let [year, month] = today.split('-').map(Number) as [number, number];
  if (period === 'week') {
    const monday = addDays(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7) + 7 * offset);
    return Array.from({ length: 7 }, (_, index) => {
      const date = addDays(monday, index);
      return { key: date, label: String(Number(date.slice(8))), from: date, to: date };
    });
  }
  if (period === 'month' || period === 'previous-month') {
    const moved = new Date(Date.UTC(year, month - 1 + (period === 'previous-month' ? -1 : 0) + offset, 1));
    year = moved.getUTCFullYear(); month = moved.getUTCMonth() + 1;
    const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return Array.from({ length: days }, (_, index) => {
      const date = `${year}-${pad(month)}-${pad(index + 1)}`;
      return { key: date, label: String(index + 1), from: date, to: date };
    });
  }
  const calendar = period === 'calendar-year';
  const count = period === 'quarter' ? 3 : 12;
  return Array.from({ length: count }, (_, index) => {
    const total = calendar ? (year + offset) * 12 + index : year * 12 + (month - 1) - (count - 1 - index);
    const y = Math.floor(total / 12);
    const m = total % 12;
    const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return { key: `${y}-${pad(m + 1)}`, label: monthNames[m]!, from: `${y}-${pad(m + 1)}-01`, to: `${y}-${pad(m + 1)}-${pad(last)}` };
  });
}

export const otherCategoriesKey = '__other';
export const uncategorizedKey = '__none';
export type Series = Readonly<{ key: string; label: string; slot: number | null; total: number; values: number[] }>;
export type Breakdown = Readonly<{ buckets: Bucket[]; series: Series[]; totals: number[]; total: number; count: number }>;

// Colour slot preferred by a category: a hash of its ID, independent of every other category.
export function categoryColorSlot(id: string): number {
  let hash = 2166136261;
  for (const char of id) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return (hash >>> 0) % colorSlots;
}

const colorSlots = 12;
// Slots for a stable set of categories (those with spending anywhere in the archive, never the selected period):
// IDs in sorted order each take their preferred slot, or the next free one, so up to 12 categories never share a colour.
// The result depends only on the set of IDs, so it is the same across periods, charts, filters, names and ordering; it can
// change only when a category gains its first spending or loses its last. Beyond 12 a finite palette must repeat: then the
// 12 categories with the most spending in the whole archive (`weights`, ties by ID) keep distinct colours, being the ones
// the charts show side by side, and the others take their hashed slot. Labels and amounts remain the primary identification.
export function categoryColorSlots(ids: Iterable<string>, weights?: ReadonlyMap<string, number>): Map<string, number> {
  const all = [...new Set(ids)].sort();
  const distinct = all.length <= colorSlots || !weights ? all
    : [...all].sort((a, b) => (weights.get(b) ?? 0) - (weights.get(a) ?? 0) || a.localeCompare(b)).slice(0, colorSlots).sort();
  const taken = new Set<number>();
  const slots = new Map<string, number>();
  for (const id of distinct) {
    let slot = categoryColorSlot(id);
    if (taken.size < colorSlots) while (taken.has(slot)) slot = (slot + 1) % colorSlots;
    taken.add(slot);
    slots.set(id, slot);
  }
  for (const id of all) if (!slots.has(id)) slots.set(id, categoryColorSlot(id));
  return slots;
}

export function breakdown(items: readonly Occurrence[], categories: readonly Category[], period: Period, today: string, offset = 0): Breakdown {
  return breakdownOver(items, categories, bucketsFor(period, today, offset));
}
// `archive`: what gives the categories their colours, when `items` is only a part of it (a trip): the same as in Analisi.
export function breakdownOver(items: readonly Occurrence[], categories: readonly Category[], buckets: Breakdown['buckets'], archive: readonly Occurrence[] = items): Breakdown {
  const from = buckets[0]!.from;
  const to = buckets[buckets.length - 1]!.to;
  const seriesMap = new Map<string, { key: string; label: string; slot: number | null; values: number[] }>();
  const categoryMap = new Map(categories.map((category) => [category.id, category]));
  const spending = new Map<string, number>();
  for (const item of archive) if (item.category_id && categoryMap.has(item.category_id)) spending.set(item.category_id, (spending.get(item.category_id) ?? 0) + item.amount_minor);
  const slots = categoryColorSlots(spending.keys(), spending);
  let count = 0;
  for (const item of items) {
    if (item.date < from || item.date > to) continue;
    const index = buckets.findIndex((bucket) => item.date >= bucket.from && item.date <= bucket.to);
    if (index === -1) continue;
    const category = categoryMap.get(item.category_id ?? '');
    const info = category ? { key: category.id, label: category.label, slot: slots.get(category.id) ?? categoryColorSlot(category.id) }
      : { key: uncategorizedKey, label: 'Senza categoria', slot: null };
    let series = seriesMap.get(info.key);
    if (!series) {
      series = { ...info, values: buckets.map(() => 0) };
      seriesMap.set(info.key, series);
    }
    series.values[index]! += item.amount_minor;
    count++;
  }
  // Only contributing categories appear; keep every category separate in the domain.
  const series = [...seriesMap.values()].sort((a, b) => a.key.localeCompare(b.key))
    .map((s) => ({ ...s, total: s.values.reduce((sum, value) => sum + value, 0) }));
  const totals = buckets.map((_, index) => series.reduce((sum, s) => sum + s.values[index]!, 0));
  return { buckets, series, totals, total: totals.reduce((sum, value) => sum + value, 0), count };
}
