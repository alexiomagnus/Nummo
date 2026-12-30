// Shopping lists (pure, no SDK). A list is a checklist of products with an optional manual total; registering it creates
// ONE ordinary one-off expense (with `list_id` and the names of the products bought) and archives the list in the same
// server transaction. Funds and budgets read that expense like any other: nothing about money is stored on the list, so
// there is nothing to count twice. Editing or deleting the expense goes through the normal expense paths.
//
// Firestore: `lists/{id}` (name, default category, total, registering expense) and a flat `listItems/{id}` collection
// (list_id, name, checked, position), so that ticking a product is one small write the SDK can queue offline. In backups
// a list carries its items as an array.
import { isListItemName, isUtcTimestamp, isUuid } from './contract.ts';
import { normalizeDescription } from './expense.ts';
import { searchKey } from './history.ts';
import { expensePolicy, listPolicy } from './policy.ts';

// `include`: the unticked products go into the expense too; `move`: they go to a new list (and stay out of the expense).
export const uncheckedModes = ['include', 'move'] as const;
export type UncheckedMode = (typeof uncheckedModes)[number];
export const isUncheckedMode = (value: unknown): value is UncheckedMode => typeof value === 'string' && (uncheckedModes as readonly string[]).includes(value);
export const listTotalModes = ['simple', 'automatic'] as const;
export type ListTotalMode = (typeof listTotalModes)[number];
const isListTotalMode = (value: unknown): value is ListTotalMode => value === 'simple' || value === 'automatic';
const isPriceMinor = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= expensePolicy.maxAmountMinor;

export function listPriceFields(item: { price_minor?: number | null }): { price_minor?: number | null } {
  return item.price_minor !== undefined ? { price_minor: item.price_minor } : {};
}

export function sumListPrices(items: readonly Pick<ListItem, 'checked' | 'price_minor'>[], unchecked: UncheckedMode) {
  let total = 0;
  let missing = 0;
  let included = 0;
  for (const item of items) {
    if (unchecked === 'move' && !item.checked) continue;
    included += 1;
    if (item.price_minor == null) missing += 1;
    else total += item.price_minor;
  }
  return { total, missing, included };
}

export function checkAutomaticListTotal(
  items: readonly ListItem[], unchecked: UncheckedMode, amount: number, names: readonly string[],
): void {
  const { total, missing, included } = sumListPrices(items, unchecked);
  const expectedNames = sortItems(items).filter((item) => unchecked === 'include' || item.checked).map((item) => item.name);
  if (!included || missing || amount !== total || names.length !== expectedNames.length
    || names.some((name, index) => name !== expectedNames[index])) {
    throw new Error('I prezzi o i prodotti della lista sono cambiati. Controlla il totale e riprova.');
  }
}

// The optional fields of a list, written only when present (lists saved before them have none).
export const optionalListFields = (data: Pick<ShoppingListData, 'fund_id' | 'unchecked' | 'total_mode'>) =>
  ({ ...(data.fund_id !== undefined ? { fund_id: data.fund_id } : {}), ...(data.unchecked !== undefined ? { unchecked: data.unchecked } : {}),
    ...(data.total_mode !== undefined ? { total_mode: data.total_mode } : {}) });

export type ShoppingListData = Readonly<{
  name: string;
  // Category proposed when the list is registered (null = none chosen yet).
  category_id: string | null;
  // Fund for checkout. Absent on lists saved before the picker was added.
  fund_id?: string | null;
  // What registration does with the products not ticked. Absent on lists saved before the choice: the preferred mode applies.
  unchecked?: UncheckedMode;
  total_mode?: ListTotalMode;
  // Total typed by hand (no prices per product); null = not entered yet.
  total_minor: number | null;
  // Expense that registered the list; null = active list. A registered list is archived (read-only).
  expense_id: string | null;
}>;
export type ShoppingList = Readonly<ShoppingListData & { id: string; created_at: string }>;
export type ListItemData = Readonly<{ list_id: string; name: string; checked: boolean; position: number; price_minor?: number | null }>;
export type ListItem = Readonly<ListItemData & { id: string }>;
// Backup shape: a list with its items (no list_id inside the items, they belong to the list around them).
export type BackupItem = Readonly<{ id: string; name: string; checked: boolean; position: number; price_minor?: number | null }>;
export type ShoppingListRecord = Readonly<ShoppingList & { items: readonly BackupItem[] }>;

export const normalizeListText = (value: string): string => normalizeDescription(value);

export function listNameError(name: string): string | null {
  const label = normalizeListText(name);
  if (!label) return 'Inserisci il nome della lista.';
  if (Array.from(label).length > listPolicy.maxNameLength) return `Usa al massimo ${listPolicy.maxNameLength} caratteri.`;
  return null;
}
export function itemNameError(name: string, count = 0): string | null {
  const label = normalizeListText(name);
  if (!label) return 'Inserisci il nome del prodotto.';
  if (Array.from(label).length > listPolicy.maxItemLength) return `Usa al massimo ${listPolicy.maxItemLength} caratteri.`;
  if (count >= listPolicy.maxItems) return `Una lista può contenere al massimo ${listPolicy.maxItems} prodotti.`;
  return null;
}

export function duplicateItemNameError(name: string, items: readonly Pick<ListItem, 'id' | 'name'>[], exceptId?: string): string | null {
  const key = normalizeListText(name).toLowerCase();
  return items.some((item) => item.id !== exceptId && normalizeListText(item.name).toLowerCase() === key)
    ? 'Prodotto già presente nella lista.' : null;
}

const asObject = (value: unknown) => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
const isListName = (value: unknown): value is string => typeof value === 'string' && value !== '' && normalizeListText(value) === value
  && Array.from(value).length <= listPolicy.maxNameLength;
const isPosition = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= listPolicy.maxPosition;

export function parseListData(v: Record<string, unknown>): ShoppingListData | null {
  const total = v.total_minor;
  const ok = isListName(v.name)
    && (v.category_id === null || isUuid(v.category_id))
    && (total === null || (typeof total === 'number' && Number.isSafeInteger(total) && total > 0 && total <= expensePolicy.maxAmountMinor))
    && (v.fund_id === undefined || v.fund_id === null || isUuid(v.fund_id))
    && (v.unchecked === undefined || isUncheckedMode(v.unchecked))
    && (v.total_mode === undefined || isListTotalMode(v.total_mode))
    && (v.expense_id === null || isUuid(v.expense_id));
  return ok ? { name: v.name as string, category_id: v.category_id as string | null, ...(v.fund_id !== undefined ? { fund_id: v.fund_id as string | null } : {}), ...(v.unchecked !== undefined ? { unchecked: v.unchecked as UncheckedMode } : {}), ...(isListTotalMode(v.total_mode) ? { total_mode: v.total_mode } : {}), total_minor: total as number | null, expense_id: v.expense_id as string | null } : null;
}
export function parseShoppingList(value: unknown): ShoppingList | null {
  const v = asObject(value);
  if (!v || !isUuid(v.id) || typeof v.created_at !== 'string' || !Number.isFinite(Date.parse(v.created_at))) return null;
  const data = parseListData(v);
  return data && { ...data, id: v.id, created_at: v.created_at };
}
type ListItemChange = Partial<Pick<ListItem, 'name' | 'checked' | 'price_minor'>>;

export function listItemPatch(item: ListItem, change: ListItemChange): ListItemChange {
  const patch: ListItemChange = {
    ...(change.name !== undefined && { name: normalizeListText(change.name) }),
    ...(change.checked !== undefined && { checked: change.checked }),
    ...listPriceFields(change),
  };
  if (!parseListItem({ ...item, ...patch })) throw new Error('Prodotto non valido.');
  return patch;
}

export type ShoppingListChange = Partial<Pick<ShoppingListData, 'name' | 'category_id' | 'fund_id' | 'unchecked' | 'total_mode' | 'total_minor'>>;
// Only the fields that differ from the copy the page had, so an edit made elsewhere to another field is kept.
export function listPatch(list: ShoppingListData, change: ShoppingListChange): ShoppingListChange {
  const name = change.name === undefined ? undefined : normalizeListText(change.name);
  return {
    ...(name !== undefined && name !== list.name && { name }),
    ...(change.category_id !== undefined && change.category_id !== list.category_id && { category_id: change.category_id }),
    ...(change.fund_id !== undefined && change.fund_id !== (list.fund_id ?? null) && { fund_id: change.fund_id }),
    ...(change.unchecked !== undefined && change.unchecked !== list.unchecked && { unchecked: change.unchecked }),
    ...(change.total_mode !== undefined && change.total_mode !== (list.total_mode ?? 'simple') && { total_mode: change.total_mode }),
    ...(change.total_minor !== undefined && change.total_minor !== list.total_minor && { total_minor: change.total_minor }),
  };
}
// A late checklist edit: the list was registered as an expense or deleted before it arrived.
export const closedListError = 'La lista è stata registrata o eliminata altrove: la modifica non è stata salvata.';

export function parseListItem(value: unknown): ListItem | null {
  const v = asObject(value);
  if (!v || !isUuid(v.id) || !isUuid(v.list_id) || !isListItemName(v.name) || typeof v.checked !== 'boolean' || !isPosition(v.position)) return null;
  const price = v.price_minor;
  if (price !== undefined && price !== null && !isPriceMinor(price)) return null;
  return { ...listPriceFields({ price_minor: price }), id: v.id, list_id: v.list_id, name: v.name, checked: v.checked, position: v.position };
}
// A list read from a backup: strict, duplicates and invalid items reject the whole list.
export function parseListRecord(value: unknown): ShoppingListRecord | null {
  const v = asObject(value);
  const list = parseShoppingList(value);
  if (!v || !list || !isUtcTimestamp(list.created_at) || !Array.isArray(v.items) || v.items.length > listPolicy.maxItems) return null;
  const items: BackupItem[] = [];
  for (const raw of v.items) {
    const item = parseListItem({ ...asObject(raw), list_id: list.id });
    if (!item || items.some((i) => i.id === item.id)) return null;
    items.push({ id: item.id, name: item.name, checked: item.checked, position: item.position, ...listPriceFields(item) });
  }
  return { ...list, items: sortItems(items) };
}

// Display and backup order: position, then ID (stable when two devices added an item at the same position).
export function sortItems<T extends { id: string; position: number }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
}
export function itemsOf<T extends { list_id: string; id: string; position: number }>(listId: string, items: readonly T[]): T[] {
  return sortItems(items.filter((item) => item.list_id === listId));
}
// Search among the products of a list, as in Uscite: every word of the query, whatever the case and the accents. Empty: all of them.
export function searchItems<T extends { name: string }>(items: readonly T[], query: string): readonly T[] {
  const words = searchKey(query).split(' ').filter(Boolean);
  return words.length ? items.filter((item) => { const name = searchKey(item.name); return words.every((word) => name.includes(word)); }) : items;
}
export function nextPosition(items: readonly { position: number }[]): number {
  return Math.min(listPolicy.maxPosition, items.reduce((max, item) => Math.max(max, item.position + 1), 0));
}
export function progress(items: readonly { checked: boolean }[]): { done: number; total: number } {
  return { done: items.filter((item) => item.checked).length, total: items.length };
}
// Names copied into the registering expense: the products actually bought, in list order.
export function purchasedNames(items: readonly { id: string; position: number; checked: boolean; name: string }[]): string[] {
  return sortItems(items).filter((item) => item.checked).map((item) => item.name);
}
// Items of a new list made from an existing one (duplicate, or the products not bought): unticked, renumbered.
export function copyItems(items: readonly BackupItem[], onlyUnchecked: boolean): Pick<BackupItem, 'name' | 'position' | 'price_minor'>[] {
  return sortItems(items).filter((item) => !onlyUnchecked || !item.checked).slice(0, listPolicy.maxItems).map((item, index) => ({ name: item.name, position: index, ...listPriceFields(item) }));
}

// active: still being filled; registered: archived with its expense; detached: archived but the expense no longer exists
// (deleted by a backup replacement or another tool).
export type ListState = 'active' | 'registered' | 'detached';
export function listState(list: Pick<ShoppingList, 'expense_id'>, expenseIds: ReadonlySet<string>): ListState {
  if (list.expense_id === null) return 'active';
  return expenseIds.has(list.expense_id) ? 'registered' : 'detached';
}

// Expense field `list_items` in Firestore: one string, names joined by '\n' (names never contain line breaks),
// so the Rules check it with one regex. Backups keep the array.
export function encodeListItems(names: readonly string[]): string {
  return names.join('\n');
}
export function decodeListItems(value: unknown): string[] | null {
  if (typeof value !== 'string') return null;
  return value === '' ? [] : value.split('\n');
}

export function sameListRecord(a: ShoppingListRecord, b: ShoppingListRecord): boolean {
  if (a.name !== b.name || a.category_id !== b.category_id || (a.fund_id ?? null) !== (b.fund_id ?? null) || a.unchecked !== b.unchecked || (a.total_mode ?? 'simple') !== (b.total_mode ?? 'simple') || a.total_minor !== b.total_minor || a.expense_id !== b.expense_id
    || a.created_at !== b.created_at || a.items.length !== b.items.length) return false;
  const x = sortItems(a.items), y = sortItems(b.items);
  return x.every((item, i) => item.id === y[i]!.id && item.name === y[i]!.name && item.checked === y[i]!.checked && item.position === y[i]!.position && (item.price_minor ?? null) === (y[i]!.price_minor ?? null));
}
