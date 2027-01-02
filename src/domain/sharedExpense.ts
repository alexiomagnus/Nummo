// Shared expenses (pure, no SDK): groups of people and what each paid and owes. Only the owner of the archive uses them; the
// other people are names. Three quantities, never mixed:
// - share: what an expense costs the owner. It is the owner's spending (Uscite, Analisi, budgets), whoever paid;
// - cash: what really left or entered a fund: the whole amount when the owner paid, a settlement when it happened;
// - balance: paid − owed of each person in the group, zero when everybody is even.
// The spending and the cash are derived from the entries, like the occurrences of a series: nothing is written twice.
import { normalizeCategoryName } from './category.ts';
import { defaultCurrency, type Currency } from './currency.ts';
import { isUtcTimestamp, isUuid, type ExpenseRecord } from './contract.ts';
import { isValidDate, normalizeDescription } from './expense.ts';
import type { FundCash } from './funds.ts';
import { merchantKey, parseMerchant } from './merchant.ts';
import { expensePolicy, civilToday } from './policy.ts';

export const sharedPolicy = {
  maxNameLength: 40,
  // People of a group besides the owner (mirrored by firestore.rules).
  maxPeople: 9,
} as const;

export type SharedPerson = Readonly<{ id: string; name: string }>;
// `self_id` is the owner's own ID in the group; `people` are the others.
export type SharedGroupData = Readonly<{ name: string; self_id: string; people: readonly SharedPerson[] }>;
export type SharedGroup = Readonly<SharedGroupData & { id: string; created_at: string }>;

export type SharedShare = Readonly<{ person_id: string; amount_minor: number }>;
// Expense: `payer_id` paid `amount_minor`, split into `shares` (positive, adding up to it). Settlement: money given back,
// with one share, of whoever received it: the same arithmetic gives the balances of both. `category_id` and `fund_id` are
// the owner's. On an expense somebody else paid, the fund is the one that will give the share back: no money has moved yet. `merchant`: the name of the shop, expenses only, absent = none. A name and
// not a merchant ID, because everybody in a synced group has their own merchants.
export type SharedEntryData = Readonly<{
  group_id: string; kind: 'expense' | 'settlement'; amount_minor: number; date: string; description: string;
  payer_id: string; shares: readonly SharedShare[]; category_id: string | null; fund_id: string | null; merchant?: string;
}>;
export type SharedEntry = Readonly<SharedEntryData & { id: string; created_at: string }>;
export type SharedArchive = Readonly<{ groups: readonly SharedGroup[]; entries: readonly SharedEntry[] }>;
export type SyncedSharedGroup = SharedGroup & Readonly<{ revision: number; updated_at: string }>;
export type SyncedSharedEntry = SharedEntry & Readonly<{ revision: number; updated_at: string }>;

// ---- Validation ----

const oneLine = (value: unknown, max: number): value is string => typeof value === 'string' && value !== ''
  && normalizeCategoryName(value) === value && Array.from(value).length <= max;
const merchantName = (value: unknown): value is string => typeof value === 'string' && parseMerchant({ id: merchantKey(value), name: value }) !== null;
const nameKey = (name: string) => normalizeCategoryName(name).toLocaleLowerCase('it');
const amount = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value <= expensePolicy.maxAmountMinor;

export function sharedNameError(name: string): string | null {
  const label = normalizeCategoryName(name);
  if (!label) return 'Inserisci un nome.';
  return Array.from(label).length > sharedPolicy.maxNameLength ? `Usa al massimo ${sharedPolicy.maxNameLength} caratteri.` : null;
}

// `alone`: a synced group starts with its host only and the others come in by invitation; a personal one always has somebody else.
export function parseSharedGroupData(value: unknown, alone = false): SharedGroupData | null {
  const v = value as Partial<SharedGroupData> | null;
  if (!v || typeof v !== 'object' || !oneLine(v.name, sharedPolicy.maxNameLength) || !isUuid(v.self_id)
    || !Array.isArray(v.people) || v.people.length < (alone ? 0 : 1) || v.people.length > sharedPolicy.maxPeople) return null;
  const ids = new Set<string>([v.self_id]);
  const names = new Set<string>();
  const people: SharedPerson[] = [];
  for (const person of v.people as unknown[]) {
    const p = person as Partial<SharedPerson> | null;
    if (!p || typeof p !== 'object' || !isUuid(p.id) || !oneLine(p.name, sharedPolicy.maxNameLength) || ids.has(p.id) || names.has(nameKey(p.name))) return null;
    ids.add(p.id); names.add(nameKey(p.name));
    people.push({ id: p.id, name: p.name });
  }
  return { name: v.name, self_id: v.self_id, people };
}

export function parseSharedEntryData(value: unknown): SharedEntryData | null {
  const v = value as Partial<SharedEntryData> | null;
  if (!v || typeof v !== 'object' || !isUuid(v.group_id) || (v.kind !== 'expense' && v.kind !== 'settlement') || !amount(v.amount_minor)
    || typeof v.date !== 'string' || !isValidDate(v.date) || v.date < expensePolicy.minDate
    || typeof v.description !== 'string' || normalizeDescription(v.description) !== v.description || Array.from(v.description).length > expensePolicy.maxDescriptionLength
    || (v.kind === 'expense' && v.description === '') || !isUuid(v.payer_id)
    || !Array.isArray(v.shares) || v.shares.length < 1 || v.shares.length > sharedPolicy.maxPeople + 1
    || (v.merchant !== undefined && !merchantName(v.merchant))
    || (v.category_id !== null && !isUuid(v.category_id)) || (v.fund_id !== null && !isUuid(v.fund_id))) return null;
  const shares: SharedShare[] = [];
  let total = 0;
  for (const item of v.shares as unknown[]) {
    const s = item as Partial<SharedShare> | null;
    if (!s || typeof s !== 'object' || !isUuid(s.person_id) || !amount(s.amount_minor) || shares.some((other) => other.person_id === s.person_id)) return null;
    total += s.amount_minor;
    shares.push({ person_id: s.person_id, amount_minor: s.amount_minor });
  }
  if (total !== v.amount_minor) return null;
  if (v.kind === 'settlement' && (shares.length !== 1 || shares[0]!.person_id === v.payer_id || v.category_id !== null || v.merchant !== undefined)) return null;
  return { group_id: v.group_id, kind: v.kind, amount_minor: v.amount_minor, date: v.date, description: v.description, payer_id: v.payer_id, shares,
    category_id: v.category_id as string | null, fund_id: v.fund_id as string | null, ...(v.merchant ? { merchant: v.merchant } : {}) };
}

const identified = (value: unknown): { id: string; created_at: string } | null => {
  const v = value as { id?: unknown; created_at?: unknown } | null;
  return v && typeof v === 'object' && isUuid(v.id) && isUtcTimestamp(v.created_at) ? { id: v.id, created_at: v.created_at } : null;
};
export function parseSharedGroup(value: unknown, alone = false): SharedGroup | null {
  const base = identified(value), data = parseSharedGroupData(value, alone);
  return base && data && { ...data, ...base };
}
export function parseSharedEntry(value: unknown): SharedEntry | null {
  const base = identified(value), data = parseSharedEntryData(value);
  return base && data && { ...data, ...base };
}
const synced = (value: unknown): { revision: number; updated_at: string } | null => {
  const v = value as { revision?: unknown; updated_at?: unknown } | null;
  return v && Number.isSafeInteger(v.revision) && (v.revision as number) >= 1 && isUtcTimestamp(v.updated_at) ? { revision: v.revision as number, updated_at: v.updated_at } : null;
};
export function parseSyncedSharedGroup(value: unknown, alone = false): SyncedSharedGroup | null {
  const record = parseSharedGroup(value, alone), sync = synced(value);
  return record && sync && { ...record, ...sync };
}
export function parseSyncedSharedEntry(value: unknown): SyncedSharedEntry | null {
  const record = parseSharedEntry(value), sync = synced(value);
  return record && sync && { ...record, ...sync };
}

// The name a new member takes: the one they sent, cleaned, with a number when somebody in the group already has it ("Maria 2").
export function memberName(wanted: unknown, taken: readonly string[]): string {
  const clip = (text: string, max: number) => Array.from(text).slice(0, max).join('').trim();
  const name = clip(normalizeCategoryName(typeof wanted === 'string' ? wanted : ''), sharedPolicy.maxNameLength);
  if (!name) throw new Error('Inserisci un nome.');
  const used = new Set(taken.map(nameKey));
  let result = name;
  for (let n = 2; used.has(nameKey(result)); n++) result = `${clip(name, sharedPolicy.maxNameLength - String(n).length - 1)} ${n}`;
  return result;
}

// Everybody an entry names belongs to its group.
export function entryFitsGroup(entry: SharedEntryData, group: SharedGroupData & { id: string }): boolean {
  const known = new Set([group.self_id, ...group.people.map((p) => p.id)]);
  return entry.group_id === group.id && known.has(entry.payer_id) && entry.shares.every((s) => known.has(s.person_id));
}
// Checked before a write: a valid entry of the group, not in the future.
export function checkSharedEntry(value: unknown, group: (SharedGroupData & { id: string }) | null, today = civilToday()): SharedEntryData {
  const data = parseSharedEntryData(value);
  if (!data || data.date > today) throw new Error('Spesa condivisa non valida.');
  if (!group) throw new Error('Il gruppo non esiste più.');
  if (!entryFitsGroup(data, group)) throw new Error('Una persona della spesa non è più nel gruppo.');
  return data;
}
// A group never loses its owner's ID, nor a person its entries name.
export function checkSharedGroup(value: unknown, previous: SharedGroup | null, entries: readonly SharedEntryData[]): SharedGroupData {
  const data = parseSharedGroupData(value);
  if (!data || (previous && previous.self_id !== data.self_id)) throw new Error('Gruppo non valido.');
  if (previous && entries.some((e) => e.group_id === previous.id && !entryFitsGroup(e, { ...data, id: previous.id }))) throw new Error('Una persona con spese nel gruppo non si può togliere.');
  return data;
}

export const sharedGroupFields = (g: SharedGroupData) => ({ name: g.name, self_id: g.self_id, people: g.people.map((p) => ({ id: p.id, name: p.name })) });
export const sharedEntryFields = (e: SharedEntryData) => ({ group_id: e.group_id, kind: e.kind, amount_minor: e.amount_minor, date: e.date, description: e.description,
  payer_id: e.payer_id, shares: e.shares.map((s) => ({ person_id: s.person_id, amount_minor: s.amount_minor })), category_id: e.category_id, fund_id: e.fund_id, ...(e.merchant ? { merchant: e.merchant } : {}) });
const same = (a: object, b: object) => JSON.stringify(a) === JSON.stringify(b);
export const sameSharedGroupData = (a: SharedGroupData, b: SharedGroupData) => same(sharedGroupFields(a), sharedGroupFields(b));
export const sameSharedEntryData = (a: SharedEntryData, b: SharedEntryData) => same(sharedEntryFields(a), sharedEntryFields(b));
export const sameSharedGroup = (a: SharedGroup, b: SharedGroup) => a.created_at === b.created_at && sameSharedGroupData(a, b);
export const sameSharedEntry = (a: SharedEntry, b: SharedEntry) => a.created_at === b.created_at && sameSharedEntryData(a, b);

// ---- Compact Firestore encoding (one string each, so the Rules check it with one regex) ----

const uuidLength = 36;
export const encodePeople = (people: readonly SharedPerson[]): string => people.map((p) => `${p.id}:${p.name}`).join('\n');
export function decodePeople(value: unknown): SharedPerson[] | null {
  if (typeof value !== 'string') return null;
  const people = value.split('\n').map((part) => ({ id: part.slice(0, uuidLength), name: part.slice(uuidLength + 1), mark: part[uuidLength] }));
  return people.every((p) => p.mark === ':') ? people.map(({ id, name }) => ({ id, name })) : null;
}
export const encodeShares = (shares: readonly SharedShare[]): string => shares.map((s) => `${s.person_id}:${s.amount_minor}`).join(';');
export function decodeShares(value: unknown): SharedShare[] | null {
  if (typeof value !== 'string') return null;
  const shares = value.split(';').map((part) => /^([0-9a-f-]{36}):([1-9]\d{0,10})$/.exec(part));
  return shares.every((match) => match !== null) ? shares.map((match) => ({ person_id: match![1]!, amount_minor: Number(match![2]) })) : null;
}

// ---- Splitting ----

// Equal parts in whole cents. The cents left over go one each to the first people, in the order given (the owner first, then
// the group's order): the shares always add up to the amount. Null: less than a cent each, or nobody.
export function equalShares(total: number, personIds: readonly string[], step: 1 | 100 = 1): SharedShare[] | null {
  const units = Math.floor(total / step);
  if (personIds.length === 0 || units < personIds.length) return null;
  const base = Math.floor(units / personIds.length);
  const left = units - base * personIds.length;
  // `step` 100: a currency without decimals. What is below one unit (never typed) stays with the first.
  return personIds.map((person_id, index) => ({ person_id, amount_minor: (base + (index < left ? 1 : 0)) * step + (index === 0 ? total - units * step : 0) }));
}
// Whether an entry was split in equal parts among the people it names (the editor opens on the matching choice).
export function isEqualSplit(entry: Pick<SharedEntryData, 'amount_minor' | 'shares'>, step: 1 | 100 = 1): boolean {
  const parts = equalShares(entry.amount_minor, entry.shares.map((s) => s.person_id), step);
  // The same cents to the same people: an amount typed one cent apart stays custom, or saving again would move that cent.
  return parts !== null && parts.every((part, index) => part.amount_minor === entry.shares[index]!.amount_minor);
}

// ---- Balances ----

// Paid − owed of everybody in the group, in the group's order (the owner first). They always add up to zero.
export function sharedBalances(group: SharedGroupData & { id: string }, entries: readonly SharedEntryData[]): Map<string, number> {
  const balances = new Map<string, number>([[group.self_id, 0], ...group.people.map((p) => [p.id, 0] as const)]);
  const add = (id: string, value: number) => balances.set(id, (balances.get(id) ?? 0) + value);
  for (const entry of entries) {
    if (entry.group_id !== group.id) continue;
    add(entry.payer_id, entry.amount_minor);
    for (const share of entry.shares) add(share.person_id, -share.amount_minor);
  }
  return balances;
}

// A tap on a person of an equal split (26 December, chosen by the user): splits → paid → left out → splits. Somebody always paid,
// so leaving out the payer gives the payment back to who had it before the tap; with nobody before, the payer stays and only
// stops splitting ("I paid everything for them").
export type SplitChoice = Readonly<{ payer: string; previous: string | null; excluded: ReadonlySet<string> }>;
export function tapPerson({ payer, previous, excluded }: SplitChoice, person: string): SplitChoice {
  const next = new Set(excluded);
  if (next.delete(person)) return { payer, previous, excluded: next };
  if (person !== payer) return { payer: person, previous: payer, excluded };
  next.add(person);
  return { payer: previous ?? payer, previous: null, excluded: next };
}

export type SharedDebt = Readonly<{ from: string; to: string; amount_minor: number }>;
// Payments that bring everybody to zero: the largest debt towards the largest credit, until none is left. At most one fewer
// than the people. Equal amounts keep the group's order, so the same balances always give the same payments.
export function settlements(balances: ReadonlyMap<string, number>): SharedDebt[] {
  const debtors = [...balances].filter(([, value]) => value < 0).map(([id, value]) => ({ id, left: -value }));
  const creditors = [...balances].filter(([, value]) => value > 0).map(([id, value]) => ({ id, left: value }));
  const largest = (items: { id: string; left: number }[]) => items.reduce((best, item) => (item.left > best.left ? item : best));
  const result: SharedDebt[] = [];
  while (debtors.some((d) => d.left > 0) && creditors.some((c) => c.left > 0)) {
    const from = largest(debtors), to = largest(creditors);
    const value = Math.min(from.left, to.left);
    from.left -= value; to.left -= value;
    result.push({ from: from.id, to: to.id, amount_minor: value });
  }
  return result;
}

// What deleting an expense leaves behind (26 December, on request). A repayment settles the whole debt with a person, not one expense:
// it can go with the expense only when that is the only one of the group and each repayment gives back exactly a share of it.
// `debts`: the group without the expense and with its repayments.
export function entryRemoval<T extends SharedEntry>(group: SharedGroup, entries: readonly T[], expense: SharedEntry): { repayments: T[]; linked: boolean; debts: SharedDebt[] } {
  const others = entries.filter((e) => e.group_id === group.id && e.id !== expense.id);
  const repayments = others.filter((e) => e.kind === 'settlement');
  const given = new Map<string, number>();
  for (const { payer_id, amount_minor } of repayments) given.set(payer_id, (given.get(payer_id) ?? 0) + amount_minor);
  const linked = repayments.length > 0 && repayments.length === others.length && repayments.every((r) => r.payer_id !== expense.payer_id && r.shares[0]!.person_id === expense.payer_id)
    && [...given].every(([person, value]) => expense.shares.some((s) => s.person_id === person && s.amount_minor === value));
  return { repayments, linked, debts: settlements(sharedBalances(group, others)) };
}

// The fund for giving back the owner's whole debt: the one chosen on the expenses others paid since the owner was last even (by time of
// recording: an older date added later still belongs to the open debt). Undefined: none of them has one. Null: they differ, so it stays to choose.
export function repaymentFund(group: SharedGroupData & { id: string }, entries: readonly SharedEntry[], fundOf: (entry: SharedEntry) => string | null = (entry) => entry.fund_id): string | null | undefined {
  let balance = 0;
  const funds = new Set<string | null>();
  for (const entry of entries.filter((e) => e.group_id === group.id).sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))) {
    const own = ownShare(group, entry), paid = entry.payer_id === group.self_id;
    balance += (paid ? entry.amount_minor : 0) - own;
    if (entry.kind === 'expense' && !paid && own > 0) funds.add(fundOf(entry));
    if (balance >= 0) funds.clear();
  }
  const [first = null] = funds;
  return funds.size > 1 ? null : first ?? undefined;
}

// ---- What the rest of the app counts ----

// Entries of a group that still exists (one deleted on another device may leave some behind for a moment), with the group.
function* known(archive: SharedArchive): Generator<[SharedGroup, SharedEntry]> {
  const groups = new Map(archive.groups.map((g) => [g.id, g]));
  for (const entry of archive.entries) { const group = groups.get(entry.group_id); if (group) yield [group, entry]; }
}
export const ownShare = (group: SharedGroupData, entry: SharedEntryData): number => entry.shares.find((s) => s.person_id === group.self_id)?.amount_minor ?? 0;

// The owner's share of each expense, in the shape of a one-off expense: what Uscite, Analisi, budgets and the CSV add up. The
// ID is the entry's; the records are never saved. The fund only when the owner paid (otherwise nothing has left it yet).
export function sharedSpending(archive: SharedArchive, currency: Currency = defaultCurrency): ExpenseRecord[] {
  const spending: ExpenseRecord[] = [];
  for (const [group, entry] of known(archive)) {
    const share = ownShare(group, entry);
    if (entry.kind !== 'expense' || share === 0) continue;
    spending.push({ id: entry.id, created_at: entry.created_at, amount_minor: share, currency, description: entry.description,
      category_id: entry.category_id, expense_date: entry.date, recurrence: null, price_changes: [], status_changes: [],
      fund_id: entry.payer_id === group.self_id ? entry.fund_id : null, list_id: null, list_items: [], source: 'web_app', schema_version: 1 });
  }
  return spending;
}
// The merchant of each expense that has one, by entry ID, as `sharedSpending` names them.
export function sharedMerchants(archive: SharedArchive): Map<string, string> {
  return new Map([...known(archive)].flatMap(([, entry]) => entry.merchant ? [[entry.id, entry.merchant] as const] : []));
}
// Money of the funds that is not the owner's spending: what was advanced for the others, and the settlements.
export function sharedCash(archive: SharedArchive): FundCash[] {
  const cash: FundCash[] = [];
  for (const [group, entry] of known(archive)) {
    if (!entry.fund_id) continue;
    const own = ownShare(group, entry);
    const value = entry.payer_id === group.self_id ? own - entry.amount_minor : entry.kind === 'settlement' ? own : 0;
    if (value !== 0) cash.push({ id: entry.id, fund_id: entry.fund_id, date: entry.date, amount_minor: value });
  }
  return cash;
}

// Most recent first; on the same day the last saved first, as in Uscite.
export function sortSharedEntries<T extends SharedEntry>(entries: readonly T[]): T[] {
  return [...entries].sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id));
}
export function sortSharedGroups<T extends SharedGroup>(groups: readonly T[]): T[] {
  return [...groups].sort((a, b) => a.name.localeCompare(b.name, 'it', { sensitivity: 'base' }) || a.id.localeCompare(b.id));
}
