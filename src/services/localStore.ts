import { checkBatch } from './quickBatch.ts';
import { aiChatData, chatAlreadyRegistered, parseAiChat } from '../domain/aiChat.ts';
import { parsePreferredDefaults } from '../domain/preferredDefaults.ts';
// "Standard" mode: the archive lives in IndexedDB on this device (localDatabase.ts). Same contract, validation and
// messages as the Firestore store, without an account or a network: every mutation is one atomic local transaction on
// the revision seen by the editor, and listeners are told after it committed (also in the other tabs of this browser).
// Records are kept in the domain shape (arrays, not the compact strings the Firestore Rules need) and are validated
// again at every read: a corrupted archive blocks edits and exports instead of hiding rows.
import { currencyChanged, currencyLocked, defaultCurrency, hasAmounts, mainCurrencies, parseCurrencySetting, type Currency } from '../domain/currency.ts';
import { planImport, validateBackupData, withCurrency, type ImportData, type ImportMode } from '../domain/backup.ts';
import { categoryNameError, normalizeCategoryName, type Category, type CategoryIcon } from '../domain/category.ts';
import { parseExpenseRequest, sameFieldValue, type ExpenseRecord } from '../domain/contract.ts';
import type { ExpenseData, ExpenseRequest } from '../domain/expense.ts';
import {
  categoryNameKey, parseSyncedBudget, parseSyncedCategory, parseSyncedExpense, parseSyncedFund, parseSyncedList, parseSyncedListItem,
  parseSyncedMovement, parseSyncedTemplate, type SyncedBudget, type SyncedCategory, type SyncedExpense, type SyncedFund,
} from '../domain/firestore.ts';
import { fundNameError, parseFundData, parseMovementData, type BudgetChange, type Fund, type FundData, type Movement, type MovementData } from '../domain/funds.ts';
import { civilToday } from '../domain/policy.ts';
import { checkAutomaticListTotal, itemNameError, listNameError, listItemPatch, listPatch, closedListError, normalizeListText, listPriceFields, optionalListFields, parseListData, type ShoppingListData, type ShoppingListRecord } from '../domain/shoppingList.ts';
import { trialTimingError } from '../domain/trial.ts';
import { parseMerchant, newMerchant, renamedMerchant, type Merchant } from '../domain/merchant.ts';
import { parseTemplateData, templateFields, templatePatch, type TemplateRecord } from '../domain/template.ts';
import { parseScannedReceipt, scannedReceiptFields, type ScannedReceipt } from '../domain/scannedReceipt.ts';
import { checkSharedEntry, checkSharedGroup, parseSyncedSharedEntry, parseSyncedSharedGroup, sameSharedEntryData, sameSharedGroupData, sharedEntryFields, sharedGroupFields, type SharedArchive, type SharedEntryData, type SharedGroupData } from '../domain/sharedExpense.ts';
import { checkTrip, parseSyncedTrip, sameTripData, tripFields, type SyncedTrip, type Trip, type TripData } from '../domain/trip.ts';
import { checkNewMerchant, invalidArchive, listRecords, type DataStore } from './dataStore.ts';
import { localStoreNames, type LocalDatabase, type LocalRow, type LocalStoreName, type LocalTx } from './localDatabase.ts';

const budgetId = 'budget';
const currencyId = 'currency';
const stateId = 'state';
const channelName = 'nummo-local';
const erasedMessage = 'erased';

// What other tabs need to hear; structurally a BroadcastChannel (injectable for tests).
export type ChangeChannel = { postMessage(message: unknown): void; onmessage: ((event: { data: unknown }) => void) | null; close(): void };
export type LocalStore = DataStore & {
  // ISO time of the last committed change on this device (null = never written). Not part of a backup.
  lastChange(): Promise<string | null>;
  // Told after every committed change, here or in another tab.
  onChange(listener: () => void): () => void;
  // Told in the other tabs after `erase` and `startOver`: they reload.
  onErased(listener: () => void): () => void;
  // "Cambia valuta" with amounts saved: an archive empty but for the categories and the preferred ones, in `currency`. One transaction.
  // The other tabs are told by `onErased`; this page reloads.
  startOver(currency: Currency): Promise<void>;
  close(): void;
};

// Rows written (null: deleted) by one transaction, by ID.
type Changes = ReadonlyMap<string, LocalRow | null>;
// `load` takes the whole store; `patch` only what a write of this tab changed, false when the watcher has nothing valid to patch.
// `reading`: whole reads under way, which may have started before that write.
type Watcher = { store: LocalStoreName; seen: number; reading: number; load: (rows: LocalRow[]) => void; patch: (changes: Changes) => boolean; fail: (reason: Error) => void };
// Beyond this many changes (an import, a merge of merchants) the store is simply read again.
const maxPatched = 500;

function parseAll<T>(rows: readonly LocalRow[], parse: (value: unknown) => T | null): T[] {
  const records = rows.map((row) => parse(row));
  if (records.some((record) => !record)) throw new Error(invalidArchive);
  return records as T[];
}
// The records after `changes`: untouched ones are the same objects, new ones go in key order as IndexedDB returns them. Null: a
// written row does not read back as a valid record.
export function patchRecords<T extends { id: string }>(records: readonly T[], changes: Changes, parse: (value: unknown) => T | null): T[] | null {
  const added = new Map<string, T>();
  for (const [id, row] of changes) if (row) { const record = parse(row); if (!record) return null; added.set(id, record); }
  const next: T[] = [];
  for (const record of records) {
    if (!changes.has(record.id)) { next.push(record); continue; }
    const written = added.get(record.id);
    if (written) { next.push(written); added.delete(record.id); }
  }
  for (const record of added.values()) {
    let low = 0, high = next.length;
    while (low < high) { const middle = (low + high) >> 1; if (next[middle]!.id < record.id) low = middle + 1; else high = middle; }
    next.splice(low, 0, record);
  }
  return next;
}
const fundFields = (data: FundData) => ({ name: data.name, icon: data.icon, color: data.color, initial_minor: data.initial_minor, start_date: data.start_date,
  recharges: [...data.recharges], budgets: [...data.budgets], budget_exceptions: [...data.budget_exceptions], archived: data.archived });
const movementFields = (m: MovementData) => ({ kind: m.kind, amount_minor: m.amount_minor, date: m.date, to_fund_id: m.to_fund_id, from_fund_id: m.from_fund_id, note: m.note });
const sameMovementData = (a: MovementData, b: MovementData) => a.kind === b.kind && a.amount_minor === b.amount_minor && a.date === b.date
  && a.to_fund_id === b.to_fund_id && a.from_fund_id === b.from_fund_id && a.note === b.note;
const listFields = (data: ShoppingListData) => ({ name: data.name, category_id: data.category_id, ...optionalListFields(data), total_minor: data.total_minor, expense_id: data.expense_id });
const sameRequest = (saved: SyncedExpense, data: ExpenseData) => Object.entries(data).every(([key, value]) => sameFieldValue(saved[key as keyof ExpenseData], value));

function openChannel(): ChangeChannel | null {
  try { return typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(channelName) as unknown as ChangeChannel; } catch { return null; }
}

export function createLocalStore(db: LocalDatabase, channel: ChangeChannel | null = openChannel()): LocalStore {
  const now = () => new Date().toISOString();
  const conflict = () => new Error('I dati sono cambiati in un’altra scheda. Riapri la modifica e riprova.');
  const watchers = new Set<Watcher>();
  const changeListeners = new Set<() => void>();
  let sequence = 0;

  // Reads the named stores once and hands each watcher its rows. A slower, older read never replaces a newer one.
  async function refresh(targets: readonly Watcher[]) {
    if (targets.length === 0) return;
    const order = ++sequence;
    const stores = [...new Set(targets.map((watcher) => watcher.store))];
    let rows: Map<LocalStoreName, LocalRow[]>;
    for (const watcher of targets) watcher.reading++;
    try {
      rows = await db.read(async (tx) => new Map(await Promise.all(stores.map(async (name) => [name, await tx.getAll(name)] as const))));
    } catch (reason) {
      for (const watcher of targets) if (watchers.has(watcher)) watcher.fail(reason instanceof Error ? reason : new Error(String(reason)));
      return;
    } finally { for (const watcher of targets) watcher.reading--; }
    for (const watcher of targets) {
      if (!watchers.has(watcher) || watcher.seen > order) continue;
      watcher.seen = order;
      watcher.load(rows.get(watcher.store)!);
    }
  }
  const watching = (names: readonly LocalStoreName[]) => [...watchers].filter((watcher) => names.includes(watcher.store));
  // After a write of this tab: the changed rows are enough (reading 50,000 expenses again took seconds at every save). The whole
  // store is read when a read under way might miss this write or another tab's, and always without a channel to hear of those.
  async function publish(names: readonly LocalStoreName[], written: ReadonlyMap<LocalStoreName, Changes> | null) {
    const again: Watcher[] = [];
    for (const watcher of watching(names)) {
      const changes: Changes = written?.get(watcher.store) ?? new Map();
      if (channel && written && watcher.reading === 0 && changes.size <= maxPatched && watcher.patch(changes)) watcher.seen = ++sequence;
      else again.push(watcher);
    }
    await refresh(again);
  }
  function subscribe<T extends { id: string }>(store: LocalStoreName, parse: (value: unknown) => T | null, deliver: (records: T[]) => void, fail: (reason: Error) => void) {
    let records: T[] | null = null;
    const give = (next: () => T[]) => { records = null; try { const value = next(); deliver(value); records = value; } catch (reason) { fail(reason as Error); } };
    const watcher: Watcher = { store, seen: 0, reading: 0, fail: (reason) => { records = null; fail(reason); },
      load: (rows) => give(() => parseAll(rows, parse)),
      patch: (changes) => {
        if (!records) return false;
        if (changes.size === 0) return true;
        const next = patchRecords(records, changes, parse);
        if (!next) return false;
        give(() => next);
        return true;
      } };
    watchers.add(watcher);
    void refresh([watcher]);
    return () => { watchers.delete(watcher); };
  }
  const watch = <T extends { id: string }>(store: LocalStoreName, parse: (value: unknown) => T | null) => (next: (value: { records: T[]; fromCache: boolean; pending: boolean; pendingIds: string[] }) => void, error: (reason: Error) => void) =>
    subscribe(store, parse, (records) => next({ records, fromCache: false, pending: false, pendingIds: [] }), error);
  const eraseListeners = new Set<() => void>();
  if (channel) channel.onmessage = (event) => {
    if (event.data === erasedMessage) { for (const listener of eraseListeners) listener(); return; }
    const names = Array.isArray(event.data) ? event.data as LocalStoreName[] : [];
    void refresh(watching(names));
    for (const listener of changeListeners) listener();
  };

  const settingsRow = (value: unknown) => value as LocalRow;

  // One atomic write, stamped with the time of the change; listeners hear of it before the caller is answered,
  // so a page that awaits a save already shows the saved data.
  async function commit<T>(stores: readonly LocalStoreName[], work: (tx: LocalTx) => Promise<T>): Promise<T> {
    const written = new Map<LocalStoreName, Map<string, LocalRow | null>>();
    let cleared = false;
    const note = (store: LocalStoreName, id: string, row: LocalRow | null) => { if (!written.has(store)) written.set(store, new Map()); written.get(store)!.set(id, row); };
    const result = await db.write(async (tx) => {
      const value = await work({ ...tx,
        put: (store, row) => { tx.put(store, row); note(store, row.id, row); },
        delete: (store, id) => { tx.delete(store, id); note(store, id, null); },
        clear: (store) => { tx.clear(store); cleared = true; },
      });
      tx.put('meta', { id: stateId, changed_at: now() });
      return value;
    });
    await publish(stores, cleared ? null : written);
    try { channel?.postMessage(stores); } catch { /* other tabs refresh when they next write or reload */ }
    // The write is already final: a failing listener must not turn it into a reported failure.
    for (const listener of changeListeners) { try { listener(); } catch { /* listener's own problem */ } }
    return result;
  }
  // Checklist edits answer at once and are saved in order in the background, like the SDK's queued writes.
  const writeErrorHandlers = new Set<(reason: unknown) => void>();
  let queue: Promise<unknown> = Promise.resolve();
  const queued = (stores: readonly LocalStoreName[], work: (tx: LocalTx) => Promise<void>) => {
    queue = queue.then(() => commit(stores, work)).catch((reason: unknown) => { for (const handler of writeErrorHandlers) handler(reason); });
  };

  // The list a checklist edit belongs to, while it can still change.
  async function openList(tx: LocalTx, id: string) {
    const list = await tx.get('lists', id);
    if (list?.expense_id !== null) throw new Error(closedListError);
    return list;
  }

  const readBudget = (row: LocalRow | undefined): SyncedBudget | null => {
    if (!row) return null;
    const budget = parseSyncedBudget(row);
    if (!budget) throw new Error(invalidArchive);
    return budget;
  };
  async function readArchive(tx: LocalTx) {
    const shared = { groups: parseAll(await tx.getAll('sharedGroups'), parseSyncedSharedGroup), entries: parseAll(await tx.getAll('sharedEntries'), parseSyncedSharedEntry) };
    const [e, c, f, m, l, i, b, s, x, r] = [await tx.getAll('expenses'), await tx.getAll('categories'), await tx.getAll('funds'), await tx.getAll('movements'),
      await tx.getAll('lists'), await tx.getAll('listItems'), await tx.get('settings', budgetId), await tx.getAll('merchants'), await tx.getAll('templates'),
      await tx.getAll('receipts')];
    const lists = parseAll(l, parseSyncedList);
    const items = parseAll(i, parseSyncedListItem);
    const saved = await tx.get('settings', currencyId);
    return { currency: saved ? parseCurrencySetting(saved) : defaultCurrency, expenses: parseAll(e, parseSyncedExpense), categories: parseAll(c, parseSyncedCategory), funds: parseAll(f, parseSyncedFund),
      movements: parseAll(m, parseSyncedMovement), lists: listRecords(lists, items), items, budgetRecord: readBudget(b), budget: readBudget(b)?.budgets ?? [],
      merchants: parseAll(s, parseMerchant), templates: parseAll(x, parseSyncedTemplate), receipts: parseAll(r, parseScannedReceipt), shared, trips: parseAll(await tx.getAll('trips'), parseSyncedTrip) };
  }
  // The merchant of an expense being written: a new one is created (an existing one keeps its name), a named one must exist.
  async function putMerchant(tx: LocalTx, merchantId: string | null, created: Merchant | null) {
    if (!merchantId) return;
    const saved = await tx.get('merchants', merchantId);
    if (saved) return;
    if (!created) throw new Error('L’esercente scelto non esiste più.');
    tx.put('merchants', { id: created.id, name: created.name });
  }
  // Every expense pointing at merchant `from` points at `to` (null: no merchant); returns how many changed.
  async function moveMerchant(tx: LocalTx, from: string, to: string | null) {
    const time = now();
    let moved = 0;
    for (const row of await tx.getAll('expenses')) {
      if (row.merchant_id !== from) continue;
      const next: LocalRow = { ...row, revision: (row.revision as number) + 1, updated_at: time };
      if (to) next.merchant_id = to; else delete next.merchant_id;
      tx.put('expenses', next);
      moved++;
    }
    return moved;
  }
  // The archive's currency may have changed in another tab since this one built the expense: one amount in the old currency would
  // make every later backup unreadable. In Avanzata the Rules refuse it.
  async function checkCurrency(tx: LocalTx, currency: Currency) {
    const saved = await tx.get('settings', currencyId);
    if (currency !== (saved ? parseCurrencySetting(saved) : defaultCurrency)) throw new Error(currencyChanged);
  }
  // The saved expense at the revision the editor saw, or a conflict.
  async function currentExpense(tx: LocalTx, previous: SyncedExpense) {
    const row = await tx.get('expenses', previous.id);
    if (!row || row.revision !== previous.revision) throw conflict();
    return row;
  }

  return {
    kind: 'local',
    watchExpenses: watch('expenses', parseSyncedExpense),
    watchCategories: watch('categories', parseSyncedCategory),
    watchFunds: watch('funds', parseSyncedFund),
    watchMovements: watch('movements', parseSyncedMovement),
    watchLists: watch('lists', parseSyncedList),
    watchListItems: watch('listItems', parseSyncedListItem),
    watchMerchants: watch('merchants', parseMerchant),
    watchTemplates: watch('templates', parseSyncedTemplate),
    watchReceipts: watch('receipts', parseScannedReceipt),
    watchTrips: watch('trips', parseSyncedTrip),
    watchChats: watch('chats', parseAiChat),
    saveChat(id, data) {
      const fields = aiChatData(data.messages, data.rows, false);
      queued(['chats'], async (tx) => {
        const current = await tx.get('chats', id);
        if (current?.registered === true) throw new Error(chatAlreadyRegistered);
        const time = now();
        tx.put('chats', { id, ...fields, created_at: current?.created_at ?? time, updated_at: time });
      });
    },
    removeChats(ids) {
      if (ids.length) queued(['chats'], async (tx) => { for (const id of ids) tx.delete('chats', id); });
    },
    watchSharedGroups: watch('sharedGroups', parseSyncedSharedGroup),
    watchSharedEntries: watch('sharedEntries', parseSyncedSharedEntry),
    watchPreferredDefaults: (next, error) => subscribe('settings', settingsRow, (rows) => {
      const row = rows.find((item) => item.id === 'preferredDefaults');
      next(row ? parsePreferredDefaults(row) : null);
    }, error),
    async savePreferredDefaults(patch, legacy) {
      await commit(['settings'], async (tx) => {
        const current = await tx.get('settings', 'preferredDefaults');
        if (current && Object.keys(patch).length === 0) return;
        const defaults = parsePreferredDefaults({ ...(current ? parsePreferredDefaults(current) : legacy), ...patch });
        tx.put('settings', { id: 'preferredDefaults', ...defaults });
      });
    },
    watchCurrency: (next, error) => subscribe('settings', settingsRow, (rows) => {
      const row = rows.find((item) => item.id === currencyId);
      next({ saved: row ? parseCurrencySetting(row) : null, confirmed: true });
    }, error),
    async saveCurrency(currency) {
      await queue;
      await commit(['settings'], async (tx) => {
        const current = await readArchive(tx);
        if (current.currency !== currency && hasAmounts(current)) throw new Error(currencyLocked);
        tx.put('settings', { id: currencyId, currency });
      });
    },
    watchBudget: (next, error) => subscribe('settings', settingsRow, (rows) => next({ budget: readBudget(rows.find((row) => row.id === budgetId)), fromCache: false, pending: false }), error),

    async createQuickBatch(rows, chat) {
      const fields = chat && aiChatData(chat.data.messages, chat.data.rows, true);
      await commit(['expenses', 'merchants', 'receipts', 'sharedEntries', 'chats'], async (tx) => {
        const savedChat = chat && await tx.get('chats', chat.id);
        const groups = new Map<string, unknown>();
        const existing = [];
        for (const row of rows) {
          existing.push(await tx.get('shared' in row ? 'sharedEntries' : 'expenses', row.id));
          if ('shared' in row) groups.set(row.shared.group_id, await tx.get('sharedGroups', row.shared.group_id));
        }
        const missing = checkBatch(rows, existing, groups);
        if (missing && savedChat?.registered === true) throw new Error(chatAlreadyRegistered);
        const time = now();
        if (chat && fields && savedChat?.registered !== true) tx.put('chats', { id: chat.id, ...fields, created_at: savedChat?.created_at ?? time, updated_at: time });
        if (!missing) return;
        for (const row of rows) {
          const stamp = { id: row.id, created_at: time, updated_at: time, revision: 1 };
          if ('shared' in row) tx.put('sharedEntries', { ...sharedEntryFields(row.shared), ...stamp });
          else {
            const { expense_id, ...data } = row.request;
            await checkCurrency(tx, data.currency);
            await putMerchant(tx, data.merchant_id ?? null, row.merchant ?? null);
            tx.put('expenses', { ...data, ...stamp });
            if (row.receipt) tx.put('receipts', { ...scannedReceiptFields(row.receipt), id: row.id, created_at: time });
          }
        }
      });
    },
    async confirmExpense(request) {
      const row = await db.read((tx) => tx.get('expenses', request.expense_id));
      const record = row ? parseSyncedExpense(row) : null;
      const { expense_id, ...data } = request;
      if (!record || !sameRequest(record, data)) throw new Error('La spesa non risulta salvata su questo dispositivo.');
      return { expense_id, created_at: record.created_at };
    },
    async createExpense(request: ExpenseRequest, merchant?: Merchant | null) {
      if (!parseExpenseRequest(request, new Date())) throw new Error('Spesa non valida.');
      const { expense_id, ...data } = request;
      const created = checkNewMerchant(data, merchant);
      return commit(['expenses', 'merchants'], async (tx) => {
        // The same request again (double press) finds its expense and writes nothing; a different one is a conflict.
        const existing = await tx.get('expenses', expense_id);
        if (existing) {
          const saved = parseSyncedExpense(existing);
          if (!saved || !sameRequest(saved, data)) throw conflict();
          return { expense_id, created_at: saved.created_at };
        }
        await checkCurrency(tx, data.currency);
        await putMerchant(tx, data.merchant_id ?? null, created);
        const created_at = now();
        tx.put('expenses', { ...data, id: expense_id, created_at, updated_at: created_at, revision: 1 });
        return { expense_id, created_at };
      });
    },
    async updateExpense(previous, data, merchant) {
      if (!parseExpenseRequest({ ...data, expense_id: previous.id }, new Date())) throw new Error('Spesa non valida.');
      const timingError = trialTimingError(previous, data, civilToday());
      if (timingError) throw new Error(timingError);
      const created = checkNewMerchant(data, merchant);
      await commit(['expenses', 'merchants'], async (tx) => {
        const current = await currentExpense(tx, previous);
        // The merchant the expense already had stays valid even if unchanged; a different one must exist or be new.
        if (data.merchant_id !== (current.merchant_id ?? null)) await putMerchant(tx, data.merchant_id ?? null, created);
        await checkCurrency(tx, data.currency);
        // Optional fields the editor does not send (first payment, calendar) stay as saved, as with a Firestore update; removed
        // payments, the merchant, the trip and the amount paid in another currency are always sent while they exist (dataOf,
        // editor), so their absence clears them (as `deleteField` does).
        const row: LocalRow = { ...current, ...data, id: previous.id, revision: previous.revision + 1, updated_at: now() };
        if (!data.skipped_payments?.length) delete row.skipped_payments;
        if (!data.merchant_id) delete row.merchant_id;
        if (!data.trip_id) delete row.trip_id;
        if (!data.original) delete row.original;
        // One unreadable row would block the whole archive: refused here, like the Rules do.
        if (!parseSyncedExpense(row)) throw new Error('Spesa non valida.');
        tx.put('expenses', row);
      });
    },
    // The linked list stays archived. The scanned receipt is removed with the expense.
    async removeExpense(previous) {
      await commit(['expenses', 'receipts'], async (tx) => {
        await currentExpense(tx, previous);
        tx.delete('expenses', previous.id);
        tx.delete('receipts', previous.id);
      });
    },
    // Rename/removal of a merchant (22 November): one transaction, the expenses and both merchant records together.
    async createMerchant(name) {
      const created = newMerchant(name);
      if (typeof created === 'string') throw new Error(created);
      await commit(['merchants'], async (tx) => {
        if (await tx.get('merchants', created.id)) throw new Error('Esiste già un esercente con questo nome.');
        tx.put('merchants', { id: created.id, name: created.name });
      });
    },
    async renameMerchant(merchant, name) {
      const target = renamedMerchant(name);
      if (typeof target === 'string') throw new Error(target);
      return commit(['expenses', 'merchants'], async (tx) => {
        if (!(await tx.get('merchants', merchant.id))) throw conflict();
        tx.put('merchants', { id: target.id, name: target.name });
        if (target.id === merchant.id) return 0;
        const moved = await moveMerchant(tx, merchant.id, target.id);
        tx.delete('merchants', merchant.id);
        return moved;
      });
    },
    async removeMerchant(merchant) {
      return commit(['expenses', 'merchants'], async (tx) => {
        const moved = await moveMerchant(tx, merchant.id, null);
        tx.delete('merchants', merchant.id);
        return moved;
      });
    },
    // One transaction: all of them or none.
    async removeAllExpenses() {
      return commit(['expenses', 'receipts'], async (tx) => {
        const rows = await tx.getAll('expenses');
        tx.clear('expenses');
        tx.clear('receipts');
        return rows.length;
      });
    },
    async saveCategory(id: string, name: string, icon: CategoryIcon | null, previous?: SyncedCategory) {
      const label = normalizeCategoryName(name);
      const validation = categoryNameError(label, []);
      if (validation) throw new Error(validation);
      const name_key = categoryNameKey(label);
      await commit(['categories'], async (tx) => {
        const current = await tx.get('categories', id);
        if (previous ? !current || current.revision !== previous.revision : current) throw conflict();
        const saved = await tx.getAll('categories');
        if (saved.some((row) => row.id !== id && row.name_key === name_key)) throw new Error('Esiste già una categoria con questo nome.');
        tx.put('categories', { id, label, icon, name_key, revision: (previous?.revision ?? 0) + 1, updated_at: now() });
      });
    },
    async removeCategory(previous) {
      await commit(['categories'], async (tx) => {
        const current = await tx.get('categories', previous.id);
        if (!current || current.revision !== previous.revision) throw conflict();
        tx.delete('categories', previous.id);
      });
    },
    async saveBudget(budgets, previous) {
      if (!parseSyncedBudget({ budgets, revision: 1, updated_at: '2000-01-01T00:00:00.000Z' })) throw new Error('Budget non valido.');
      await commit(['settings'], async (tx) => {
        const current = await tx.get('settings', budgetId);
        if (previous ? !current || current.revision !== previous.revision : current) throw conflict();
        tx.put('settings', { id: budgetId, budgets: [...budgets], revision: (previous?.revision ?? 0) + 1, updated_at: now() });
      });
    },
    async saveFund(id: string, data: FundData, previous?: SyncedFund) {
      if (!parseFundData({ ...data })) throw new Error('Fondo non valido.');
      if (previous && previous.start_date !== data.start_date) throw new Error('La data di inizio di un fondo non si può cambiare.');
      await commit(['funds'], async (tx) => {
        const current = await tx.get('funds', id);
        if (previous ? !current || current.revision !== previous.revision : current) throw conflict();
        // A fund that keeps its name is never refused: two saved with the same one can still be edited and archived.
        const nameError = previous?.name === data.name ? null : fundNameError(data.name, parseAll(await tx.getAll('funds'), parseSyncedFund), id);
        if (nameError) throw new Error(nameError);
        const time = now();
        tx.put('funds', current ? { ...current, ...fundFields(data), revision: previous!.revision + 1, updated_at: time }
          : { id, ...fundFields(data), created_at: time, updated_at: time, revision: 1 });
      });
    },
    // With its incomes, all or nothing. The expenses keep the ID of a fund that is gone, which reads as no fund.
    async removeFund(previous, movements = []) {
      await commit(['funds', 'movements'], async (tx) => {
        const current = await tx.get('funds', previous.id);
        if (!current || current.revision !== previous.revision) throw conflict();
        for (const movement of movements) {
          const saved = parseSyncedMovement(await tx.get('movements', movement.id));
          if (!saved || !sameMovementData(saved, movement)) throw conflict();
          tx.delete('movements', movement.id);
        }
        tx.delete('funds', previous.id);
      });
    },
    // The ID comes from the dialog: repeating the same request finds the movement and never writes a second one.
    async createMovement(id: string, data: MovementData) {
      if (!parseMovementData({ ...data })) throw new Error('Movimento non valido.');
      await commit(['movements'], async (tx) => {
        const current = await tx.get('movements', id);
        if (current) {
          const saved = parseSyncedMovement(current);
          if (!saved || !sameMovementData(saved, data)) throw conflict();
          return;
        }
        tx.put('movements', { id, ...movementFields(data), created_at: now() });
      });
    },
    // No revision on a movement: what the editor opened must still be what is saved. Repeating a change already saved is not a conflict.
    async updateMovement(previous, data) {
      if (!parseMovementData({ ...data }) || data.kind !== previous.kind) throw new Error('Movimento non valido.');
      await commit(['movements'], async (tx) => {
        const current = parseSyncedMovement(await tx.get('movements', previous.id));
        if (!current) throw conflict();
        if (sameMovementData(current, data)) return;
        if (!sameMovementData(current, previous)) throw conflict();
        tx.put('movements', { id: current.id, ...movementFields(data), created_at: current.created_at });
      });
    },
    async removeMovement(previous) {
      await commit(['movements'], async (tx) => {
        const current = parseSyncedMovement(await tx.get('movements', previous.id));
        if (!current || !sameMovementData(current, previous)) throw conflict();
        tx.delete('movements', previous.id);
      });
    },
    // Explicit assignment of a fund to expenses saved without one, and to shared ones whose fund was deleted: all of them or none.
    async assignFund(records, fundId, shared = []) {
      return commit(['expenses', 'sharedEntries'], async (tx) => {
        const time = now();
        for (const record of records) {
          const current = await currentExpense(tx, record);
          tx.put('expenses', { ...current, fund_id: fundId, revision: record.revision + 1, updated_at: time });
        }
        for (const entry of shared) {
          const current = await tx.get('sharedEntries', entry.id);
          if (!current || current.revision !== entry.revision) throw conflict();
          tx.put('sharedEntries', { ...current, fund_id: fundId, revision: entry.revision + 1, updated_at: time });
        }
        return records.length + shared.length;
      });
    },

    onQueuedWriteError(handler) { writeErrorHandlers.add(handler); return () => { writeErrorHandlers.delete(handler); }; },
    createList(id, data, items = []) {
      const list = { name: normalizeListText(data.name), category_id: data.category_id, ...optionalListFields(data), total_minor: null, expense_id: null };
      if (listNameError(list.name) || !parseListData(list) || items.some((i) => itemNameError(i.name))) throw new Error('Lista non valida.');
      const rows = items.map((item) => ({ id: crypto.randomUUID(), list_id: id, name: normalizeListText(item.name), checked: false, position: item.position, ...listPriceFields(item) }));
      queued(['lists', 'listItems'], async (tx) => {
        const time = now();
        tx.put('lists', { id, ...list, created_at: time, updated_at: time });
        for (const row of rows) tx.put('listItems', row);
      });
    },
    updateList(list, change) {
      const patch = listPatch(list, change);
      if (list.expense_id !== null || !parseListData({ ...listFields(list), ...patch })) throw new Error('Lista non valida.');
      if (Object.keys(patch).length === 0) return;
      queued(['lists'], async (tx) => { tx.put('lists', { ...await openList(tx, list.id), ...patch, updated_at: now() }); });
    },
    removeList(list) {
      queued(['lists', 'listItems'], async (tx) => {
        tx.delete('lists', list.id);
        for (const item of await tx.getAll('listItems')) if (item.list_id === list.id) tx.delete('listItems', item.id);
      });
    },
    addListItem(listId, name, position, priceMinor) {
      const item = { id: crypto.randomUUID(), list_id: listId, name: normalizeListText(name), checked: false, position, ...listPriceFields({ price_minor: priceMinor }) };
      if (!parseSyncedListItem(item)) throw new Error('Prodotto non valido.');
      queued(['listItems'], async (tx) => {
        await openList(tx, listId);
        // Another tab may have filled the list meanwhile: a list over the limit could not be restored from a backup.
        const full = itemNameError(item.name, (await tx.getAll('listItems')).filter((row) => row.list_id === listId).length);
        if (full) throw new Error(full);
        tx.put('listItems', item);
      });
    },
    updateListItem(item, change) {
      const patch = listItemPatch(item, change);
      if (Object.keys(patch).length === 0) return;
      queued(['listItems'], async (tx) => {
        await openList(tx, item.list_id);
        const current = await tx.get('listItems', item.id);
        if (current) tx.put('listItems', { ...current, ...patch });
      });
    },
    removeListItem(item) {
      queued(['listItems'], async (tx) => {
        await openList(tx, item.list_id);
        tx.delete('listItems', item.id);
      });
    },
    saveTemplate(id, data, previous) {
      const fields = templateFields(data);
      if (!parseTemplateData({ ...fields })) throw new Error('Template non valido.');
      const patch = previous ? templatePatch(previous, fields) : fields;
      if (Object.keys(patch).length === 0) return;
      queued(['templates'], async (tx) => {
        const current = await tx.get('templates', id);
        const time = now();
        if (previous) {
          if (!current) throw conflict();
          const updated = { ...current, ...patch, updated_at: time };
          if (!parseSyncedTemplate(updated)) throw new Error(invalidArchive);
          tx.put('templates', updated);
          return;
        }
        tx.put('templates', { id, ...fields, created_at: typeof current?.created_at === 'string' ? current.created_at : time, updated_at: time });
      });
    },
    removeTemplate(template) {
      queued(['templates'], async (tx) => { tx.delete('templates', template.id); });
    },
    removeReceipt(receipt: ScannedReceipt) {
      queued(['receipts'], async (tx) => { tx.delete('receipts', receipt.id); });
    },
    async saveSharedGroup(id: string, data: SharedGroupData, previous) {
      await commit(['sharedGroups', 'sharedEntries'], async (tx) => {
        const current = await tx.get('sharedGroups', id);
        const saved = current ? parseSyncedSharedGroup(current) : null;
        if (!previous && saved && sameSharedGroupData(saved, data)) return;
        if (previous ? saved?.revision !== previous.revision : current) throw conflict();
        const entries = previous ? parseAll(await tx.getAll('sharedEntries'), parseSyncedSharedEntry) : [];
        const fields = sharedGroupFields(checkSharedGroup(data, saved, entries));
        const time = now();
        tx.put('sharedGroups', { id, ...fields, created_at: saved?.created_at ?? time, updated_at: time, revision: (saved?.revision ?? 0) + 1 });
      });
    },
    async removeSharedGroup(previous) {
      await commit(['sharedGroups', 'sharedEntries'], async (tx) => {
        const current = await tx.get('sharedGroups', previous.id);
        if (!current || current.revision !== previous.revision) throw conflict();
        for (const entry of await tx.getAll('sharedEntries')) if (entry.group_id === previous.id) tx.delete('sharedEntries', entry.id);
        tx.delete('sharedGroups', previous.id);
      });
    },
    async saveSharedEntry(id: string, data: SharedEntryData, previous) {
      await commit(['sharedEntries'], async (tx) => {
        const current = await tx.get('sharedEntries', id);
        const saved = current ? parseSyncedSharedEntry(current) : null;
        if (!previous && saved && sameSharedEntryData(saved, data)) return;
        if (previous ? saved?.revision !== previous.revision : current) throw conflict();
        const group = await tx.get('sharedGroups', data.group_id);
        const fields = sharedEntryFields(checkSharedEntry(data, group ? parseSyncedSharedGroup(group) : null));
        const time = now();
        tx.put('sharedEntries', { id, ...fields, created_at: saved?.created_at ?? time, updated_at: time, revision: (saved?.revision ?? 0) + 1 });
      });
    },
    async removeSharedEntry(previous, repayments = []) {
      const removed = [previous, ...repayments];
      await commit(['sharedEntries'], async (tx) => {
        for (const { id, revision } of removed) if ((await tx.get('sharedEntries', id))?.revision !== revision) throw conflict();
        for (const { id } of removed) tx.delete('sharedEntries', id);
      });
    },
    async saveTrip(id: string, data: TripData, previous?: SyncedTrip) {
      await commit(['trips'], async (tx) => {
        const current = await tx.get('trips', id);
        const saved = current ? parseSyncedTrip(current) : null;
        if (!previous && saved && sameTripData(saved, data)) return;
        if (previous ? saved?.revision !== previous.revision : current) throw conflict();
        const moved = saved !== null && saved.currency !== data.currency;
        const fields = tripFields(checkTrip(data, saved, moved && (await tx.getAll('expenses')).some((row) => row.trip_id === id)));
        const time = now();
        tx.put('trips', { id, ...fields, created_at: saved?.created_at ?? time, updated_at: time, revision: (saved?.revision ?? 0) + 1 });
      });
    },
    async removeTrip(previous: SyncedTrip) {
      await commit(['trips'], async (tx) => {
        if ((await tx.get('trips', previous.id))?.revision !== previous.revision) throw conflict();
        tx.delete('trips', previous.id);
      });
    },
    // ONE write creates the expense and archives the list. Repeating it finds the same expense and does nothing; a list
    // already registered is refused, so a purchase is never counted twice.
    async registerList(list, expenseId, data, itemId, unchecked = 'include') {
      if (data.list_id !== list.id || data.recurrence !== null || !parseExpenseRequest({ ...data, expense_id: expenseId }, new Date())) throw new Error('Spesa non valida.');
      // Checklist edits still in the background queue come first.
      await queue;
      await commit(['expenses', 'lists', 'listItems'], async (tx) => {
        const currentList = await tx.get('lists', list.id);
        const existing = await tx.get('expenses', expenseId);
        if (existing) {
          const saved = parseSyncedExpense(existing);
          if (saved && currentList && currentList.expense_id === expenseId && sameRequest(saved, data)) return;
          throw conflict();
        }
        if (!currentList) throw new Error('La lista non esiste più.');
        if (currentList.expense_id !== null) throw new Error('Questa lista è già stata registrata come spesa.');
        const item = await tx.get('listItems', itemId);
        if (item?.list_id !== list.id) throw new Error('La lista è vuota o i prodotti sono cambiati.');
        if ((currentList.total_mode ?? 'simple') !== (list.total_mode ?? 'simple')) throw conflict();
        if (currentList.total_mode === 'automatic') {
          const items = parseAll((await tx.getAll('listItems')).filter((row) => row.list_id === list.id), parseSyncedListItem);
          const storedMode = currentList.unchecked === 'include' || currentList.unchecked === 'move' ? currentList.unchecked : unchecked;
          checkAutomaticListTotal(items, storedMode, data.amount_minor, data.list_items);
        }
        await checkCurrency(tx, data.currency);
        const time = now();
        tx.put('expenses', { ...data, id: expenseId, created_at: time, updated_at: time, revision: 1 });
        tx.put('lists', { ...currentList, expense_id: expenseId, total_minor: data.amount_minor, updated_at: time });
      });
    },

    async exportSnapshot() {
      await queue;
      const { currency, expenses, categories, funds, movements, lists, budget, merchants, templates, receipts, shared, trips } = await db.read(readArchive);
      return { currency, expenses, categories, funds, movements, lists, budget, merchants, templates, receipts, shared, trips };
    },
    // Preview for the import dialog: what each mode would do on the data saved now. No writes.
    async previewImport(data: ImportData) {
      await queue;
      const current = await db.read(readArchive);
      return { merge: planImport(data, current, 'merge'), replace: planImport(data, current, 'replace') };
    },
    // 'merge' only adds (identical items skipped; any conflict blocks the whole import). 'replace' makes the archive equal
    // to the file. Either way it is ONE local transaction: the plan is computed inside it on the data it will change, and
    // a failure at any point leaves the archive exactly as it was — never a half-restored database.
    async importRecords(records: readonly ExpenseRecord[], categoryRecords: readonly Category[], mode: ImportMode = 'merge', fundRecords: readonly Fund[] = [],
      movementRecords: readonly Movement[] = [], shoppingLists: readonly ShoppingListRecord[] = [], generalBudget: readonly BudgetChange[] = [], merchantRecords: readonly Merchant[] = [],
      templateRecords: readonly TemplateRecord[] = [], receiptRecords: readonly ScannedReceipt[] = [], _recovery?: unknown, sharedRecords?: SharedArchive, currency?: Currency, tripRecords?: readonly Trip[]) {
      const valid = validateBackupData(records, categoryRecords, fundRecords, movementRecords, shoppingLists, generalBudget, merchantRecords, templateRecords, receiptRecords, sharedRecords, tripRecords);
      const checked = currency ? withCurrency(valid, currency) : valid;
      await queue;
      await commit(['expenses', 'categories', 'funds', 'movements', 'lists', 'listItems', 'settings', 'merchants', 'templates', 'receipts', 'sharedGroups', 'sharedEntries', 'trips'], async (tx) => {
        const current = await readArchive(tx);
        const plan = planImport(checked, current, mode);
        if (plan.conflicts.length > 0) throw new Error(`Importazione bloccata: ${plan.conflicts.length} elementi diversi dai dati salvati. Nessuna modifica.`);
        if (plan.setCurrency) tx.put('settings', { id: currencyId, currency: plan.setCurrency });
        const time = now();
        // A replaced list goes with all its items; items of no kept list are removed too.
        const keptLists = new Set(current.lists.filter((l) => !plan.removeListIds.includes(l.id)).map((l) => l.id));
        const removedItems = current.items.filter((i) => !keptLists.has(i.list_id));
        for (const id of plan.removeExpenseIds) tx.delete('expenses', id);
        for (const id of plan.removeMovementIds) tx.delete('movements', id);
        for (const id of plan.removeFundIds) tx.delete('funds', id);
        for (const item of removedItems) tx.delete('listItems', item.id);
        for (const id of plan.removeListIds) tx.delete('lists', id);
        for (const id of plan.removeCategoryIds) tx.delete('categories', id);
        for (const id of plan.removeMerchantIds) tx.delete('merchants', id);
        for (const m of plan.addMerchants) tx.put('merchants', { id: m.id, name: m.name });
        for (const id of plan.removeTemplateIds) tx.delete('templates', id);
        for (const t of plan.addTemplates) tx.put('templates', { id: t.id, ...templateFields(t), created_at: t.created_at, updated_at: time });
        for (const id of plan.removeReceiptIds) tx.delete('receipts', id);
        for (const r of plan.addReceipts) tx.put('receipts', { id: r.id, ...scannedReceiptFields(r), items: [...r.items], created_at: r.created_at });
        for (const id of plan.removeSharedEntryIds) tx.delete('sharedEntries', id);
        for (const id of plan.removeSharedGroupIds) tx.delete('sharedGroups', id);
        for (const g of plan.addSharedGroups) tx.put('sharedGroups', { id: g.id, ...sharedGroupFields(g), created_at: g.created_at, updated_at: time, revision: 1 });
        for (const e of plan.addSharedEntries) tx.put('sharedEntries', { id: e.id, ...sharedEntryFields(e), created_at: e.created_at, updated_at: time, revision: 1 });
        for (const id of plan.removeTripIds) tx.delete('trips', id);
        for (const trip of plan.addTrips) tx.put('trips', { id: trip.id, ...tripFields(trip), created_at: trip.created_at, updated_at: time, revision: 1 });
        const takenNames = new Map(current.categories.filter((c) => !plan.removeCategoryIds.includes(c.id)).map((c) => [c.name_key, c.id]));
        for (const c of plan.addCategories) {
          const name_key = categoryNameKey(c.label);
          if (takenNames.has(name_key) && takenNames.get(name_key) !== c.id) throw conflict();
          takenNames.set(name_key, c.id);
          tx.put('categories', { id: c.id, label: c.label, icon: c.icon, name_key, revision: 1, updated_at: time });
        }
        for (const f of plan.addFunds) tx.put('funds', { id: f.id, ...fundFields(f), created_at: f.created_at, updated_at: time, revision: 1 });
        for (const m of plan.addMovements) tx.put('movements', { id: m.id, ...movementFields(m), created_at: m.created_at });
        for (const e of plan.addExpenses) tx.put('expenses', { ...e, updated_at: time, revision: 1 });
        const takenItems = new Set(current.items.filter((i) => keptLists.has(i.list_id)).map((i) => i.id));
        for (const list of plan.addLists) {
          if (list.items.some((i) => takenItems.has(i.id))) throw conflict();
          tx.put('lists', { id: list.id, ...listFields(list), created_at: list.created_at, updated_at: time });
          for (const i of list.items) { takenItems.add(i.id); tx.put('listItems', { id: i.id, list_id: list.id, name: i.name, checked: i.checked, position: i.position, ...listPriceFields(i) }); }
        }
        if (plan.setBudget) tx.put('settings', { id: budgetId, budgets: plan.setBudget, revision: (current.budgetRecord?.revision ?? 0) + 1, updated_at: time });
      });
    },

    async lastChange() {
      const row = await db.read((tx) => tx.get('meta', stateId));
      return typeof row?.changed_at === 'string' ? row.changed_at : null;
    },
    onChange(listener) { changeListeners.add(listener); return () => { changeListeners.delete(listener); }; },
    async startOver(currency) {
      if (!mainCurrencies.includes(currency)) throw new Error('Valuta dell’archivio non riconosciuta: aggiorna Nummo.');
      await queue;
      await db.write(async (tx) => {
        const preferred = await tx.get('settings', 'preferredDefaults');
        for (const store of localStoreNames) if (store !== 'categories') tx.clear(store);
        tx.put('settings', { id: currencyId, currency });
        if (preferred) tx.put('settings', { id: 'preferredDefaults', ...parsePreferredDefaults(preferred), fund: '' });
      });
      try { channel?.postMessage(erasedMessage); } catch { /* the other tabs see it when they reload */ }
    },
    async erase(clearDevice) {
      await queue;
      await db.write(async (tx) => { for (const store of localStoreNames) tx.clear(store); });
      clearDevice();
      try { channel?.postMessage(erasedMessage); } catch { /* the other tabs find it empty when they reload */ }
    },
    onErased(listener) { eraseListeners.add(listener); return () => { eraseListeners.delete(listener); }; },
    close() { watchers.clear(); changeListeners.clear(); eraseListeners.clear(); try { channel?.close(); } catch { /* already closed */ } db.close(); },
  };
}
