import type { SyncedTrip, Trip, TripData } from '../domain/trip.ts';
import type { PreferredDefaults } from '../domain/preferredDefaults.ts';
// The one persistence contract of the app. Two implementations, never mixed and never copied into each other:
// - firestoreStore.ts: "Avanzata", the user's own Firebase project (BYOF);
// - localStore.ts: "Standard", IndexedDB on this device.
// Hooks and pages only know this type, so every feature works the same on both.
import type { Currency } from '../domain/currency.ts';
import type { ImportData, ImportMode, ImportPlan } from '../domain/backup.ts';
import type { Category, CategoryIcon } from '../domain/category.ts';
import type { ExpenseRecord, Receipt } from '../domain/contract.ts';
import type { ExpenseData, ExpenseRequest } from '../domain/expense.ts';
import type { SyncedBudget, SyncedCategory, SyncedExpense, SyncedFund, SyncedList, SyncedListItem, SyncedMovement, SyncedTemplate } from '../domain/firestore.ts';
import type { AiChat, AiChatData } from '../domain/aiChat.ts';
import type { TemplateData, TemplateRecord } from '../domain/template.ts';
import type { ScannedReceipt } from '../domain/scannedReceipt.ts';
import type { BudgetChange, Fund, FundData, Movement, MovementData } from '../domain/funds.ts';
import type { SharedArchive, SharedEntryData, SharedGroupData, SyncedSharedEntry, SyncedSharedGroup } from '../domain/sharedExpense.ts';
import { parseMerchant, type Merchant } from '../domain/merchant.ts';
import { listPriceFields, optionalListFields, sortItems, type ShoppingListData, type ShoppingListRecord, type UncheckedMode } from '../domain/shoppingList.ts';

export type SnapshotState<T> = { records: T[]; fromCache: boolean; pending: boolean; pendingIds: string[] };
export type BudgetSnapshot = { budget: SyncedBudget | null; fromCache: boolean; pending: boolean };
// `saved` null: no choice in the archive, which is then in euros. `confirmed`: said by the archive itself (not by a cache that may
// lack it, nor by a project whose Rules do not know the document yet).
// `refused`: those Rules.
export type CurrencySnapshot = { saved: Currency | null; confirmed: boolean; refused?: boolean };
export type Unsubscribe = () => void;
type Watch<T> = (next: (value: SnapshotState<T>) => void, error: (reason: Error) => void) => Unsubscribe;

// A complete, confirmed copy of the archive (backups and CSV).
export type ArchiveSnapshot = {
  currency: Currency;
  expenses: SyncedExpense[]; categories: SyncedCategory[]; funds: SyncedFund[]; movements: SyncedMovement[];
  lists: ShoppingListRecord[]; budget: BudgetChange[]; merchants: Merchant[]; templates: SyncedTemplate[]; receipts: ScannedReceipt[];
  shared: { groups: SyncedSharedGroup[]; entries: SyncedSharedEntry[] };
  trips: SyncedTrip[];
};

export type ReplacementBackup = Readonly<{ json: string; at: string }>;

export type DataStore = {
  // `local` writes are atomic and final at once: there is no queue, no server confirmation and no "uncertain" outcome.
  readonly kind: 'firestore' | 'local';
  watchExpenses: Watch<SyncedExpense>;
  watchCategories: Watch<SyncedCategory>;
  watchFunds: Watch<SyncedFund>;
  watchMovements: Watch<SyncedMovement>;
  watchLists: Watch<SyncedList>;
  watchListItems: Watch<SyncedListItem>;
  watchBudget(next: (value: BudgetSnapshot) => void, error: (reason: Error) => void): Unsubscribe;
  // Merchants (merchant.ts): created together with the first expense that uses them; since 22 November (on request) renamed or
  // removed from the "Esercenti" page, since 24 December also created there, and removed by a "replace" import.
  watchMerchants: Watch<Merchant>;
  // A merchant without expenses (`newMerchant`). Refused when its key is taken: the saved one is never rewritten.
  createMerchant(name: string): Promise<void>;
  // New name (`renamedMerchant`). Same key: only the displayed name changes. Another key: the expenses that use the merchant
  // point at the new one, which is created or, when it already exists, takes the typed name (the two become one); then the
  // old one is deleted. Returns how many expenses moved. Firestore: groups of transactions on the server's revisions, not
  // atomic over all of them (running it again finishes the job); local: one transaction.
  renameMerchant(merchant: Merchant, name: string): Promise<number>;
  // Removes the merchant and takes it off every expense that uses it (the expenses stay, without a merchant). Returns how
  // many expenses changed; same atomicity as `renameMerchant`.
  removeMerchant(merchant: Merchant): Promise<number>;
  watchTemplates: Watch<SyncedTemplate>;
  // Scanned receipts ("Scansioni & AI", scannedReceipt.ts): written only with their expense (`createQuickBatch`), deleted with
  // it (`removeExpense`, `removeAllExpenses`) or on their own only when the expense is no longer there (`removeReceipt`). Never edited.
  watchReceipts: Watch<ScannedReceipt>;
  // Entries of "Compila con AI", all or nothing, each with its new merchant and its scanned receipt (same ID).
  // `chat`: the chat the entries come from, saved as registered in the same atomic write. One already registered only finds the same
  // expenses again, it never adds them a second time.
  createQuickBatch(rows: readonly import('../domain/quickAi.ts').QuickWrite[], chat?: { id: string; data: AiChatData }): Promise<void>;
  // Chats of "AI" (aiChat.ts): drafts saved in the background like a template, the last write wins; a registered chat never changes.
  // Not part of exports and imports.
  watchChats: Watch<AiChat>;
  // `exists`: the chat is already saved (its creation time stays).
  saveChat(id: string, data: AiChatData, exists: boolean): void;
  removeChats(ids: readonly string[]): void;
  // Read-only verification of an uncertain save; never a second write.
  confirmExpense(request: ExpenseRequest): Promise<Receipt>;
  // `merchant`: a merchant used for the first time (its ID is `request.merchant_id`), saved in the same atomic write as the
  // expense; a merchant that already exists keeps the name it has.
  createExpense(request: ExpenseRequest, merchant?: Merchant | null): Promise<Receipt>;
  // Updates and removals act on the revision seen when the editor opened; a newer one is an explicit conflict.
  updateExpense(previous: SyncedExpense, data: ExpenseData, merchant?: Merchant | null): Promise<void>;
  removeExpense(previous: SyncedExpense): Promise<void>;
  // "Elimina tutte le spese" (Archiviazione e backup, 22 November, on request): every expense and series with their scanned
  // receipts, nothing else (categories, funds, movements, lists, templates and merchants stay; a registered list is left "detached"). Returns
  // how many were removed. Explicit gesture only, after a confirmation and an automatic backup copy.
  removeAllExpenses(): Promise<number>;
  saveCategory(id: string, name: string, icon: CategoryIcon | null, previous?: SyncedCategory): Promise<void>;
  removeCategory(previous: SyncedCategory): Promise<void>;
  watchPreferredDefaults(next: (value: PreferredDefaults | null) => void, error: (reason: Error) => void): Unsubscribe;
  savePreferredDefaults(patch: Partial<PreferredDefaults>, legacy: PreferredDefaults): Promise<void>;
  // Main currency of the archive (currency.ts). It changes only while the saved archive holds no amount: checked again here, on the
  // data of the server or of the device, and refused with `currencyLocked`.
  watchCurrency(next: (value: CurrencySnapshot) => void, error: (reason: Error) => void): Unsubscribe;
  saveCurrency(currency: Currency): Promise<void>;
  // "Cambia valuta" with amounts saved: an archive empty but for the categories and the preferred ones, in `currency`. The page reloads
  // afterwards. Local: one transaction, the other tabs are told. Firestore: groups on the server, the currency last and only once no amount
  // is left; an interruption says so, and running it again finishes the job.
  startOver(currency: Currency): Promise<void>;
  // "Ripristina Nummo": empties the whole archive, then `clearDevice` removes what this browser keeps. The page reloads; same atomicity.
  erase(clearDevice: () => void): Promise<void>;
  saveBudget(budgets: readonly BudgetChange[], previous: SyncedBudget | null): Promise<void>;
  saveFund(id: string, data: FundData, previous?: SyncedFund): Promise<void>;
  // `movements`: the ones deleted with it (`fundRemoval`), still equal to those seen. Its expenses are not written: they count as without a fund.
  removeFund(previous: SyncedFund, movements?: readonly SyncedMovement[]): Promise<void>;
  createMovement(id: string, data: MovementData): Promise<void>;
  // Change or deletion of a movement still equal to the one seen (it has no revision); the kind and the creation time stay.
  updateMovement(previous: SyncedMovement, data: MovementData): Promise<void>;
  removeMovement(previous: SyncedMovement): Promise<void>;
  assignFund(records: readonly SyncedExpense[], fundId: string, shared?: readonly SyncedSharedEntry[]): Promise<number>;
  // Checklist edits: validated at once (they throw), saved in the background; a failed save reaches this handler.
  onQueuedWriteError(handler: (reason: unknown) => void): Unsubscribe;
  createList(id: string, data: Pick<ShoppingListData, 'name' | 'category_id' | 'fund_id' | 'unchecked' | 'total_mode'>, items?: readonly { name: string; position: number; price_minor?: number | null }[]): void;
  updateList(list: SyncedList, change: Partial<Pick<ShoppingListData, 'name' | 'category_id' | 'fund_id' | 'unchecked' | 'total_mode' | 'total_minor'>>): void;
  removeList(list: SyncedList, items: readonly SyncedListItem[]): void;
  addListItem(listId: string, name: string, position: number, priceMinor?: number | null): void;
  updateListItem(item: SyncedListItem, change: Partial<Pick<SyncedListItem, 'name' | 'checked' | 'price_minor'>>): void;
  removeListItem(item: SyncedListItem): void;
  // Template writes are validated at once and saved in the background. On edit, `previous` is the copy the editor opened.
  saveTemplate(id: string, data: TemplateData, previous?: SyncedTemplate): void;
  removeTemplate(template: SyncedTemplate): void;
  // A receipt alone (its expense stays): plain delete, saved in the background like a template.
  removeReceipt(receipt: ScannedReceipt): void;
  registerList(list: SyncedList, expenseId: string, data: ExpenseData, itemId: string, unchecked?: UncheckedMode): Promise<void>;
  // Shared expenses (sharedExpense.ts): confirmed transactions on the revision seen, like funds. The ID comes from the open
  // editor, so repeating the same creation finds it and writes nothing. A group keeps the people its entries name; removing it
  // removes its entries.
  watchSharedGroups: Watch<SyncedSharedGroup>;
  watchSharedEntries: Watch<SyncedSharedEntry>;
  saveSharedGroup(id: string, data: SharedGroupData, previous?: SyncedSharedGroup): Promise<void>;
  removeSharedGroup(previous: SyncedSharedGroup): Promise<void>;
  saveSharedEntry(id: string, data: SharedEntryData, previous?: SyncedSharedEntry): Promise<void>;
  // `repayments` go with the expense in one write: all or nothing.
  removeSharedEntry(previous: SyncedSharedEntry, repayments?: readonly SyncedSharedEntry[]): Promise<void>;
  // Trips (trip.ts): confirmed transactions on the revision seen, with the ID of the open editor, like the groups. The currency of a trip
  // some expense names does not change; removing a trip leaves its expenses as they are.
  watchTrips: Watch<SyncedTrip>;
  saveTrip(id: string, data: TripData, previous?: SyncedTrip): Promise<void>;
  removeTrip(previous: SyncedTrip): Promise<void>;
  exportSnapshot(): Promise<ArchiveSnapshot>;
  previewImport(data: ImportData): Promise<{ merge: ImportPlan; replace: ImportPlan }>;
  importRecords(records: readonly ExpenseRecord[], categoryRecords: readonly Category[], mode?: ImportMode, fundRecords?: readonly Fund[],
    movementRecords?: readonly Movement[], shoppingLists?: readonly ShoppingListRecord[], generalBudget?: readonly BudgetChange[], merchantRecords?: readonly Merchant[],
    templateRecords?: readonly TemplateRecord[], receiptRecords?: readonly ScannedReceipt[], replacementBackup?: ReplacementBackup, shared?: SharedArchive,
    // Of the amounts imported; absent when there are none (categories only).
    currency?: Currency, tripRecords?: readonly Trip[]): Promise<void>;
};

// Lists of the archive with their items (backups and import plans). Items whose list no longer exists are left out.
export function listRecords(lists: readonly SyncedList[], items: readonly SyncedListItem[]): ShoppingListRecord[] {
  return lists.map((l) => ({ id: l.id, name: l.name, category_id: l.category_id, ...optionalListFields(l), total_minor: l.total_minor, expense_id: l.expense_id, created_at: l.created_at,
    items: sortItems(items.filter((i) => i.list_id === l.id)).map((i) => ({ id: i.id, name: i.name, checked: i.checked, position: i.position, ...listPriceFields(i) })) }));
}
export const invalidArchive = 'Archivio non valido: esportazione e modifiche bloccate.';

// The merchant sent with a new or edited expense must be the one its `merchant_id` names (checked by both stores).
export function checkNewMerchant(data: Pick<ExpenseData, 'merchant_id'>, merchant: Merchant | null | undefined): Merchant | null {
  if (!merchant) return null;
  if (data.merchant_id !== merchant.id || !parseMerchant(merchant)) throw new Error('Esercente non valido.');
  return merchant;
}
