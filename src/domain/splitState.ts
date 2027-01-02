// How a shared expense is being split while it is written: the same rules in Nuova spesa ("Dividi") and in the editor of a saved one.
// Plain data, so that the draft of Nuova spesa keeps it as it is (services/expenseDraft.ts).
import { parseNonnegativeAmountMinor } from './expense.ts';
import { equalShares, isEqualSplit, tapPerson, type SharedDebt, type SharedEntryData, type SharedGroupData, type SharedShare } from './sharedExpense.ts';

// `payer` '': the owner. `previous`: who had paid before the last tap that moved the payment (tapPerson). `excluded`: left out of the
// equal parts, so a new person joins by default. `typed`: the amounts written for each person; null = equal parts.
export type SplitState = Readonly<{ payer: string; previous: string | null; excluded: readonly string[]; typed: Readonly<Record<string, string>> | null }>;
export const evenSplit: SplitState = { payer: '', previous: null, excluded: [], typed: null };

type People = Pick<SharedGroupData, 'self_id' | 'people'>;
const everybody = (group: People) => [group.self_id, ...group.people.map((person) => person.id)];

export function splitOfEntry(entry: Pick<SharedEntryData, 'payer_id' | 'amount_minor' | 'shares'>, group: People, step: 1 | 100, text: (amount: number) => string): SplitState {
  return { payer: entry.payer_id, previous: null, excluded: everybody(group).filter((person) => !entry.shares.some((s) => s.person_id === person)),
    typed: isEqualSplit(entry, step) ? null : Object.fromEntries(entry.shares.map((s) => [s.person_id, text(s.amount_minor)])) };
}

// `amount`: the part of the person; null = not known yet (no total) or not an amount. `custom` with amounts typed by hand.
export type SplitView = Readonly<{
  custom: boolean; total: number | null; payer: string; mine: boolean; owes: boolean;
  people: readonly Readonly<{ id: string; included: boolean; payer: boolean; amount: number | null }>[];
  // Still to assign (negative: too much); always 0 with equal parts or without a total.
  left: number; debts: readonly SharedDebt[];
}>;

export function viewSplit(group: People, state: SplitState, total: number | null, step: 1 | 100): SplitView {
  const all = everybody(group), { typed } = state;
  const payer = all.includes(state.payer) ? state.payer : group.self_id;
  const included = all.filter((person) => !state.excluded.includes(person));
  const parts = typed || total === null ? null : equalShares(total, included, step);
  const people = all.map((id) => {
    const amount = typed ? (typed[id]?.trim() ? parseNonnegativeAmountMinor(typed[id]!) : 0) : included.includes(id) ? parts?.find((s) => s.person_id === id)?.amount_minor ?? null : 0;
    return { id, included: typed ? amount !== 0 : included.includes(id), payer: id === payer, amount };
  });
  const own = people[0]!;
  return { custom: typed !== null, total, payer, mine: payer === group.self_id, people,
    owes: payer !== group.self_id && (typed ? (own.amount ?? 0) > 0 : own.included),
    left: typed && total !== null ? total - people.reduce((sum, person) => sum + (person.amount ?? 0), 0) : 0,
    // With amounts typed by hand everybody but the payer keeps a row, whatever is typed: the fields below the table must not move while typing.
    debts: (typed ? people : people.filter((person) => person.included && person.amount !== null)).filter((person) => !person.payer)
      .map((person) => ({ from: person.id, to: payer, amount_minor: person.amount ?? 0 })) };
}

// With amounts typed by hand the amounts say who splits: a tap only moves the payment.
export function tapSplit(state: SplitState, view: SplitView, person: string): SplitState {
  if (state.typed) return { ...state, payer: person, previous: null };
  const next = tapPerson({ payer: view.payer, previous: state.previous, excluded: new Set(state.excluded) }, person);
  return { ...state, payer: next.payer, previous: next.previous, excluded: [...next.excluded] };
}

// The amounts start from the equal parts on screen, with zero for who is left out.
export function toggleCustomSplit(state: SplitState, view: SplitView, text: (amount: number) => string): SplitState {
  return { ...state, typed: state.typed ? null : Object.fromEntries(view.people.map((person) => [person.id, person.amount === null ? '' : text(person.amount)])) };
}

// The shares to save, or why they cannot be. Without a total there is nothing to say here: the amount has its own error.
export function splitShares(view: SplitView): { shares: readonly SharedShare[]; error?: undefined } | { shares?: undefined; error: string } {
  if (view.custom && view.people.some((person) => person.amount === null)) return { error: 'Importo non valido (es. 12,50).' };
  if (view.left !== 0) return { error: 'La somma delle quote deve essere uguale all’importo.' };
  if (!view.custom && !view.people.some((person) => person.included)) return { error: 'Scegli almeno una persona.' };
  if (view.total === null) return { shares: [] };
  if (view.people.some((person) => person.included && person.amount === null)) return { error: 'L’importo è troppo piccolo per dividerlo.' };
  return { shares: view.people.flatMap((person) => person.included && person.amount ? [{ person_id: person.id, amount_minor: person.amount }] : []) };
}

// Untrusted input (the draft kept on the device): anything unexpected gives the plain split.
export function parseSplitState(value: unknown): SplitState | null {
  const v = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
  const id = (item: unknown): item is string => typeof item === 'string' && item.length <= 100;
  if (!v || !id(v.payer) || !(v.previous === null || id(v.previous)) || !Array.isArray(v.excluded) || v.excluded.length > 100 || !v.excluded.every(id)) return null;
  const typed = v.typed;
  if (typed !== null && (typeof typed !== 'object' || Array.isArray(typed) || !Object.entries(typed as object).every(([key, text]) => id(key) && id(text)))) return null;
  return { payer: v.payer, previous: v.previous, excluded: v.excluded, typed: typed as SplitState['typed'] };
}

// ---- The ring of "Dividi" (SplitRing) ----

// Left out of the equal parts, or with a zero typed for somebody left out. Somebody who splits stays in while their amount is being typed.
export const leftOut = (state: SplitState, person: Readonly<{ id: string; included: boolean }>): boolean => !person.included && state.excluded.includes(person.id);

// In or out of the split, whoever paid. Parts set by hand start again from equal ones: there is no right place to take the missing part from.
// The last one left stays in.
export function toggleShare(state: SplitState, view: SplitView, person: string): SplitState {
  const out = new Set(view.people.filter((p) => leftOut(state, p)).map((p) => p.id));
  if (!out.delete(person)) out.add(person);
  return out.size === view.people.length ? state : { ...state, previous: null, excluded: [...out], typed: null };
}

// An amount typed for one person. Between two people the other part follows; with more, `left` says what is missing.
export function typeShare(state: SplitState, view: SplitView, person: string, value: string, text: (amount: number) => string): SplitState {
  const typed: Record<string, string> = { ...(state.typed ?? toggleCustomSplit(state, view, text).typed), [person]: value };
  const others = view.people.filter((p) => p.id !== person && !leftOut(state, p));
  const amount = value.trim() ? parseNonnegativeAmountMinor(value) : 0;
  if (others.length === 1 && view.total !== null && amount !== null && amount <= view.total) typed[others[0]!.id] = text(view.total - amount);
  return { ...state, typed };
}

// Round steps for a finger on the ring: 1, 2 or 5 and zeros, at most 200 in the whole amount.
export function shareSnap(total: number, step: 1 | 100): number {
  for (let unit: number = step; ; unit *= 10) for (const times of [1, 2, 5]) if (total / (unit * times) <= 200) return unit * times;
}

// The border between two neighbours of the ring, moved so that `from` has about `wanted`: what one gains the other loses. It stops at the
// equal part, and before either part gets too thin to hold (a part already thinner can only grow). All parts equal = equal parts again.
export function moveShare(state: SplitState, view: SplitView, from: string, to: string, wanted: number, step: 1 | 100, text: (amount: number) => string): SplitState {
  const amountOf = (id: string) => view.people.find((p) => p.id === id)?.amount ?? 0;
  const total = view.total;
  if (total === null) return state;
  const a = amountOf(from), b = amountOf(to), snap = shareSnap(total, step);
  const sharing = view.people.filter((p) => p.included).map((p) => p.id);
  const equal = new Map(equalShares(total, sharing, step)?.map((s) => [s.person_id, s.amount_minor]));
  const fair = equal.get(from);
  const least = Math.min(Math.ceil(total / 20 / snap) * snap, a, b);
  const rounded = fair !== undefined && Math.abs(wanted - fair) < snap ? fair : Math.round(wanted / snap) * snap;
  const value = Math.min(Math.max(rounded, least), a + b - least);
  const parts = new Map(view.people.map((p) => [p.id, p.id === from ? value : p.id === to ? a + b - value : p.amount ?? 0]));
  const excluded = view.people.filter((p) => !p.included).map((p) => p.id);
  const even = sharing.every((id) => parts.get(id) === equal.get(id));
  return { ...state, excluded, typed: even ? null : Object.fromEntries([...parts].map(([id, amount]) => [id, text(amount)])) };
}
