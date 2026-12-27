// Shared by the integrity tests (docs/test-integrita.md): a seeded generator of synthetic archives and an oracle of the money
// figures. The oracle deliberately calls no function of `src/domain`: it walks the calendar day by day with BigInt totals, so an
// error in the app's arithmetic cannot hide in its own expected result. Runs in Node and, with the types stripped, in the browser.
import type { ImportData } from '../../src/domain/backup.ts';
import type { ExpenseRecord } from '../../src/domain/contract.ts';
import type { Fund, Movement } from '../../src/domain/funds.ts';

// ---- Seeded values ----

export type Random = { next(): number; int(min: number, max: number): number; pick<T>(items: readonly T[]): T; chance(p: number): boolean; uuid(): string };
// mulberry32: the same seed gives the same archive on every machine.
export function random(seed: number): Random {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (min: number, max: number) => min + Math.floor(next() * (max - min + 1));
  const hex = (length: number) => Array.from({ length }, () => int(0, 15).toString(16)).join('');
  return { next, int, pick: (items) => items[int(0, items.length - 1)]!, chance: (p) => next() < p,
    uuid: () => `${hex(8)}-${hex(4)}-4${hex(3)}-a${hex(3)}-${hex(12)}` };
}

const texts = ['Caffè', 'Spesa "grande"; metà', "L'affitto", '=1+1', '🍕 pizza', 'Ærø', '日本 旅行', 'a', 'x'.repeat(100), '<b>nota</b>', 'e\u0301te\u0301'.normalize('NFC'), '-5'];
const dayMs = 86_400_000;
export const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * dayMs).toISOString().slice(0, 10);

// A valid archive of `size` expenses with every kind of record, dated up to `today`.
export function syntheticArchive(seed: number, size: number, today: string, years = 4): ImportData {
  const r = random(seed);
  const past = (days = years * 365) => addDays(today, -r.int(0, days));
  const time = (date: string) => `${addDays(date, -1)}T${String(r.int(0, 23)).padStart(2, '0')}:00:00.${String(r.int(0, 999)).padStart(3, '0')}Z`;
  const amount = () => r.pick([1, 5, 99, 100, 101, 999, 1999, r.int(1, 50_000), r.int(1, 5_000_000)]);
  const categories = Array.from({ length: 12 }, (_, i) => ({ id: r.uuid(), label: `Categoria ${i}`, icon: null }));
  const funds: Fund[] = Array.from({ length: 5 }, (_, i) => {
    const start_date = addDays(today, -r.int(200, years * 365));
    const month = start_date.slice(0, 7);
    return { id: r.uuid(), name: `Fondo ${i}`, icon: null, color: i, initial_minor: r.int(0, 1_000_000), start_date,
      recharges: r.chance(0.7) ? [{ month, amount_minor: amount(), day: r.pick([1, 15, 28, 29, 30, 31]), active: true },
        ...(r.chance(0.5) ? [{ month: today.slice(0, 7), amount_minor: amount(), day: r.int(1, 31), active: r.chance(0.5) }] : [])] : [],
      budgets: [{ month, amount_minor: amount() }], budget_exceptions: [], archived: i === 4, created_at: time(start_date) };
  }).map((f) => ({ ...f, recharges: f.recharges.filter((c, i, all) => i === 0 || c.month > all[i - 1]!.month) }));
  const movements: Movement[] = Array.from({ length: Math.min(40, size) }, () => {
    const date = past(), to = r.pick(funds), from = r.pick(funds.filter((f) => f !== to)), income = r.chance(0.5);
    return { id: r.uuid(), kind: income ? 'income' : 'transfer', amount_minor: amount(), date, to_fund_id: to.id, from_fund_id: income ? null : from.id, note: r.chance(0.5) ? 'Nota' : '', created_at: time(date) };
  });
  const merchants = ['Amazon', 'eBay', "L'Angolo", 'Bar da Mario', 'A/B 100%'].map((name) => ({ id: `m-${name.toLowerCase().replaceAll('%', '%25').replaceAll('/', '%2F')}`, name }));
  const trips = [{ id: r.uuid(), name: 'Londra', currency: 'GBP' as const, start_date: past(), end_date: null, rate: '1.2', archived: false, created_at: time(past()) }];
  const expenses: ExpenseRecord[] = Array.from({ length: size }, () => {
    const date = past(), recurring = r.chance(size > 2000 ? 0.01 : 0.2), value = amount();
    const base = { id: r.uuid(), amount_minor: value, currency: 'EUR' as const, description: r.pick(texts), category_id: r.chance(0.9) ? r.pick(categories).id : null,
      expense_date: date, price_changes: [], status_changes: [], fund_id: r.chance(0.8) ? r.pick(funds).id : null, list_id: null, list_items: [], source: 'web_app' as const,
      created_at: time(date), ...(r.chance(0.5) ? { merchant_id: r.pick(merchants).id } : {}) };
    if (!recurring) return { ...base, recurrence: null, schema_version: 1, ...(r.chance(0.1) ? { trip_id: trips[0]!.id, original: { currency: 'GBP' as const, amount_minor: amount(), rate: '1.2' } } : {}) };
    const recurrence = r.pick(['weekly', 'monthly', 'yearly'] as const);
    const cancelled = past(300);
    return { ...base, recurrence, schema_version: 1,
      price_changes: r.chance(0.5) ? [{ index: 1, amount_minor: amount(), once: true }, { index: 3, amount_minor: amount(), once: false }] : [],
      status_changes: r.chance(0.4) && cancelled > date ? [{ date: cancelled, status: 'cancelled' as const }, ...(r.chance(0.5) && addDays(cancelled, 40) <= today ? [{ date: addDays(cancelled, 40), status: 'active' as const }] : [])] : [],
      ...(r.chance(0.3) ? { skipped_payments: [0, 2] } : {}) };
  });
  const oneOff = expenses.filter((e) => !e.recurrence);
  const receipts = oneOff.slice(0, 5).map((e) => ({ id: e.id, merchant: 'Bar', total_minor: e.amount_minor, date: e.expense_date, items: ['Pane', 'Latte'], discount_minor: null, provider: 'openai' as const, created_at: e.created_at }));
  const listExpense = oneOff[6];
  const lists = [
    { id: r.uuid(), name: 'Attiva', category_id: categories[0]!.id, total_minor: null, expense_id: null, created_at: time(today), items: Array.from({ length: 8 }, (_, i) => ({ id: r.uuid(), name: `Prodotto ${i}`, checked: r.chance(0.5), position: i, price_minor: r.chance(0.5) ? amount() : null })) },
    ...(listExpense ? [{ id: r.uuid(), name: 'Registrata', category_id: null, total_minor: listExpense.amount_minor, expense_id: listExpense.id, created_at: listExpense.created_at, items: [{ id: r.uuid(), name: 'Pane', checked: true, position: 0 }] }] : []),
  ];
  const [self, marco, anna] = [r.uuid(), r.uuid(), r.uuid()];
  const group = { id: r.uuid(), name: 'Casa', self_id: self, people: [{ id: marco, name: 'Marco' }, { id: anna, name: 'Anna' }], created_at: time(past()) };
  const entries = Array.from({ length: 10 }, () => {
    const date = past(), shares = [self, marco, anna].map((person_id) => ({ person_id, amount_minor: r.int(1, 5000) }));
    return { id: r.uuid(), group_id: group.id, kind: 'expense' as const, amount_minor: shares.reduce((sum, s) => sum + s.amount_minor, 0), date, description: 'Cena', payer_id: r.pick([self, marco, anna]), shares, category_id: null, fund_id: null, created_at: time(date) };
  });
  return { currency: 'EUR', expenses, categories, funds, movements, lists, merchants, trips, receipts, budget: [{ month: today.slice(0, 7), amount_minor: 100_000 }],
    templates: [{ id: r.uuid(), description: 'Benzina', amount_minor: 5000, date: today, category_id: categories[1]!.id, fund_id: funds[0]!.id, merchant: 'Q8', created_at: time(today) }], shared: { groups: [group], entries } };
}

// ---- Oracle ----

const leap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const monthDays = (y: number, m: number) => [31, leap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]!;
function* days(from: string, to: string) {
  let [y, m, d] = from.split('-').map(Number) as [number, number, number];
  for (;;) {
    const date = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    if (date > to) return;
    yield { date, y, m, d };
    if (++d > monthDays(y, m)) { d = 1; if (++m > 12) { m = 1; y++; } }
  }
}
export type Payment = { id: string; date: string; amount: bigint; index: number };
// The payments of one expense up to `today`, by looking at every day since it started.
export function expectedPayments(e: ExpenseRecord, today: string): Payment[] {
  if (!e.recurrence) return e.expense_date <= today ? [{ id: e.id, date: e.expense_date, amount: BigInt(e.amount_minor), index: 0 }] : [];
  let start = e.first_payment_date ?? e.expense_date, every: string = e.recurrence, week = 0;
  let index = 0;
  const found: Payment[] = [];
  for (const { date, y, m, d } of days(start, today)) {
    const change = e.calendar_changes?.find((c) => c.index === index);
    if (change) { if (date < change.start) continue; if (date === change.start) { start = change.start; every = change.recurrence; week = 0; } }
    const [, startMonth, startDay] = start.split('-').map(Number) as [number, number, number];
    const due = every === 'weekly' ? week++ % 7 === 0 : d === Math.min(startDay, monthDays(y, m)) && (every === 'monthly' || m === startMonth);
    if (!due) continue;
    let price = e.amount_minor;
    for (const c of e.price_changes) if (!c.once && c.index <= index) price = c.amount_minor;
    for (const c of e.price_changes) if (c.once && c.index === index) price = c.amount_minor;
    let active = true;
    for (const c of e.status_changes) if (c.date < date) active = c.status === 'active';
    if (active && !e.skipped_payments?.includes(index)) found.push({ id: e.id, date, amount: BigInt(price), index });
    index++;
  }
  return found;
}
export function expectedBalance(fund: Fund, movements: readonly Movement[], payments: ReadonlyMap<string, readonly Payment[]>, expenses: readonly ExpenseRecord[], today: string): bigint {
  let total = fund.start_date <= today ? BigInt(fund.initial_minor) : 0n;
  if (fund.recharges.length) for (const { date, y, m, d } of days(fund.start_date, today)) {
    const rule = fund.recharges.filter((c) => c.month <= date.slice(0, 7)).at(-1);
    if (rule?.active && d === Math.min(rule.day, monthDays(y, m))) total += BigInt(rule.amount_minor);
  }
  for (const m of movements) if (m.date <= today) total += m.to_fund_id === fund.id ? BigInt(m.amount_minor) : m.from_fund_id === fund.id ? -BigInt(m.amount_minor) : 0n;
  for (const e of expenses) if (e.fund_id === fund.id) for (const p of payments.get(e.id) ?? []) total -= p.amount;
  return total;
}

// ---- Comparison ----

const arrays = ['expenses', 'categories', 'funds', 'movements', 'lists', 'merchants', 'templates', 'receipts', 'trips'] as const;
// The meaning of an archive: records by ID, without revisions, write times and the order of the rows; an absent optional field and an
// empty one are the same.
export function meaning(data: Partial<Record<string, unknown>>): Record<string, unknown> {
  const plain = (value: unknown): unknown => Array.isArray(value) ? value.map(plain)
    : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).filter(([key, v]) => !['revision', 'updated_at', 'name_key'].includes(key) && v !== null && v !== undefined && !(Array.isArray(v) && v.length === 0))
      .sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, v]) => [key, plain(v)])) : value;
  const byId = (items: unknown) => [...(items as { id: string }[] | undefined ?? [])].sort((a, b) => (a.id < b.id ? -1 : 1)).map(plain);
  const shared = data.shared as { groups?: unknown; entries?: unknown } | undefined;
  return { currency: data.currency ?? 'EUR', budget: data.budget ?? [], ...Object.fromEntries(arrays.map((key) => [key, byId(data[key])])), groups: byId(shared?.groups), entries: byId(shared?.entries) };
}
