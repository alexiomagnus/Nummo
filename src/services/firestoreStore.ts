import { decodeOriginal, encodeOriginal } from '../domain/exchange.ts';
import { checkTrip, parseSyncedTrip, sameTrip, sameTripData, tripFields, type SyncedTrip, type Trip, type TripData } from '../domain/trip.ts';
import { checkBatch } from './quickBatch.ts';
import { aiChatData, chatAlreadyRegistered, decodeAiChatField, parseAiChat, storedAiChat, type AiChat } from '../domain/aiChat.ts';
import { emptyProfile, profileRef } from './profile.ts';
import { emptyPreferredDefaults, parsePreferredDefaults } from '../domain/preferredDefaults.ts';
import { encodeTrialPrices, decodeTrialPrices } from '../domain/pricing.ts';
import { decodeCalendarChanges, encodeCalendarChanges } from '../domain/recurrence.ts';
import { trialTimingError } from '../domain/trial.ts';
import { civilToday } from '../domain/policy.ts';
import {
  collection, deleteDoc, deleteField, doc, getDocFromServer, getDocsFromServer, onSnapshot, runTransaction, serverTimestamp, setDoc,
  Timestamp, updateDoc, writeBatch, limit, query, where, type Firestore, type DocumentData, type QuerySnapshot,
} from 'firebase/firestore';
import { currencyLocked, defaultCurrency, hasAmounts, mainCurrencies, parseCurrencySetting, type Currency } from '../domain/currency.ts';
import { createdAhead, makeBackup, planImport, sameCategory, sameExpense, sameFund, sameMovement, validateBackupData, withCurrency, type ImportData, type ImportMode } from '../domain/backup.ts';
import type { ExpenseData, ExpenseRequest } from '../domain/expense.ts';
import { parseExpenseRequest, sameFieldValue, type ExpenseRecord } from '../domain/contract.ts';
import { categoryNameError, normalizeCategoryName, type Category, type CategoryIcon } from '../domain/category.ts';
import { decodeStatusChanges, encodeStatusChanges } from '../domain/subscription.ts';
import { decodeSkippedPayments, encodeSkippedPayments } from '../domain/skippedPayments.ts';
import { categoryNameKey, parseSyncedBudget, type SyncedBudget, parseSyncedCategory, parseSyncedExpense, parseSyncedFund, parseSyncedList, parseSyncedListItem, parseSyncedMovement, parseSyncedTemplate, type SyncedTemplate, type SyncedCategory, type SyncedExpense, type SyncedFund, type SyncedList, type SyncedListItem, type SyncedMovement } from '../domain/firestore.ts';
import { checkAutomaticListTotal, decodeListItems, encodeListItems, listNameError, itemNameError, listItemPatch, listPatch, closedListError, normalizeListText, listPriceFields, optionalListFields, parseListData, sameListRecord, type ShoppingListData, type ShoppingListRecord, type UncheckedMode } from '../domain/shoppingList.ts';
import { decodeBudgets, decodeRecharges, encodeBudgets, encodeRecharges, fundNameError, parseFundData, parseMovementData, sameBudgets, type BudgetChange, type Fund, type FundData, type Movement, type MovementData } from '../domain/funds.ts';

import { parseMerchant, newMerchant, renamedMerchant, type Merchant } from '../domain/merchant.ts';
import { parseTemplateData, sameTemplate, templateFields, templatePatch, type TemplateData, type TemplateRecord } from '../domain/template.ts';
import { parseScannedReceipt, sameScannedReceipt, scannedReceiptFields, type ScannedReceipt, type ScannedReceiptData } from '../domain/scannedReceipt.ts';
import { checkSharedEntry, checkSharedGroup, decodePeople, decodeShares, encodePeople, encodeShares, parseSyncedSharedEntry, parseSyncedSharedGroup, sameSharedEntry, sameSharedEntryData, sameSharedGroup, sameSharedGroupData, sharedEntryFields, sharedGroupFields, type SharedArchive, type SharedEntryData, type SharedGroupData, type SyncedSharedEntry, type SyncedSharedGroup } from '../domain/sharedExpense.ts';
import { checkNewMerchant, listRecords, type BudgetSnapshot, type DataStore, type SnapshotState } from './dataStore.ts';
import { errorCode } from './errorCode.ts';
import { trackPendingWrites } from './pendingWrites.ts';
export type { BudgetSnapshot, SnapshotState } from './dataStore.ts';
// The stored schedule is a compact string (see firestore.rules); undecodable → the record check fails (archive invalid).
function readBudget(data: DocumentData | undefined): SyncedBudget | null {
  if (!data) return null;
  const budget = parseSyncedBudget({ budgets: decodeBudgets(data.budgets), revision: data.revision,
    updated_at: data.updated_at instanceof Timestamp ? data.updated_at.toDate().toISOString() : data.updated_at });
  if (!budget) throw new Error('Archivio non valido: esportazione e modifiche bloccate.');
  return budget;
}
function decode(data: DocumentData, id: string) {
  return { ...data, ...(data.schema_version === 2 || data.schema_version === 3 ? { price_changes: decodeTrialPrices(data.price_changes) } : {}), ...('calendar_changes' in data ? { calendar_changes: decodeCalendarChanges(data.calendar_changes) } : {}), ...('status_changes' in data ? { status_changes: decodeStatusChanges(data.status_changes) } : {}),
    ...('original' in data ? { original: decodeOriginal(data.original) } : {}),
    ...('skipped_payments' in data ? { skipped_payments: decodeSkippedPayments(data.skipped_payments) } : {}),
    ...('list_items' in data ? { list_items: decodeListItems(data.list_items) } : {}), id, created_at: data.created_at instanceof Timestamp ? data.created_at.toDate().toISOString() : data.created_at,
    updated_at: data.updated_at instanceof Timestamp ? data.updated_at.toDate().toISOString() : data.updated_at };
}
// Fund schedules are stored as compact strings (see firestore.rules); undecodable strings fail the record check.
function decodeFund(data: DocumentData, id: string) {
  const base = decode(data, id);
  return { ...base, recharges: decodeRecharges(data.recharges), budgets: decodeBudgets(data.budgets), budget_exceptions: decodeBudgets(data.budget_exceptions) };
}
function storedFund(data: FundData) {
  return { name: data.name, icon: data.icon, color: data.color, initial_minor: data.initial_minor, start_date: data.start_date,
    recharges: encodeRecharges(data.recharges), budgets: encodeBudgets(data.budgets), budget_exceptions: encodeBudgets(data.budget_exceptions), archived: data.archived };
}
const movementFields = (m: MovementData) => ({ kind: m.kind, amount_minor: m.amount_minor, date: m.date, to_fund_id: m.to_fund_id, from_fund_id: m.from_fund_id, note: m.note });
const sameMovementData = (a: MovementData, b: MovementData) => a.kind === b.kind && a.amount_minor === b.amount_minor && a.date === b.date
  && a.to_fund_id === b.to_fund_id && a.from_fund_id === b.from_fund_id && a.note === b.note;
function parseSnapshot<T>(snapshot: QuerySnapshot, parse: (value: unknown) => T | null, read: (data: DocumentData, id: string) => unknown = decode): SnapshotState<T> {
  const records = snapshot.docs.map((item) => parse(read(item.data({ serverTimestamps: 'estimate' }), item.id)));
  if (records.some((item) => !item)) throw new Error('Archivio non valido: esportazione e modifiche bloccate.');
  return { records: records as T[], fromCache: snapshot.metadata.fromCache, pending: snapshot.metadata.hasPendingWrites, pendingIds: snapshot.docs.filter((d) => d.metadata.hasPendingWrites).map((d) => d.id) };
}
// `status_changes` is stored (encoded as one string) only when a series has one: records without it (every
// one-off expense and series never paused) keep the exact shape that Rules published before statuses accept.
// Likewise `fund_id` is stored only when the expense has a fund (expenses saved before funds existed have none), and
// `list_id` + `list_items` (names joined by '\n') only for the expense that registered a shopping list.
// `merchant_id` likewise only when the expense has a merchant, `trip_id` and `original` (one string) when it belongs to a trip or was paid in
// another currency.
function stored<T extends Pick<ExpenseData, 'status_changes' | 'fund_id' | 'list_id' | 'list_items' | 'merchant_id' | 'trip_id' | 'original' | 'schema_version' | 'price_changes' | 'calendar_changes' | 'skipped_payments'>>(data: T) {
  const { status_changes, fund_id, list_id, list_items, merchant_id, trip_id, original, calendar_changes, skipped_payments, ...rest } = data;
  return { ...rest, price_changes: data.schema_version >= 2 ? encodeTrialPrices(data.price_changes) : data.price_changes, ...(calendar_changes?.length ? { calendar_changes: encodeCalendarChanges(calendar_changes) } : {}), ...(status_changes.length ? { status_changes: encodeStatusChanges(status_changes) } : {}),
    ...(skipped_payments?.length ? { skipped_payments: encodeSkippedPayments(skipped_payments) } : {}), ...(fund_id ? { fund_id } : {}), ...(merchant_id ? { merchant_id } : {}), ...(trip_id ? { trip_id } : {}), ...(original ? { original: encodeOriginal(original) } : {}),
    ...(list_id ? { list_id, list_items: encodeListItems(list_items) } : {}) };
}
// A merchant document holds only its displayed name: the document ID is the key of that name (merchant.ts).
const decodeMerchant = (data: DocumentData, id: string) => ({ ...data, id });
const storedMerchant = (m: Merchant) => ({ name: m.name });
// A scanned receipt: products as one string joined by '\n' ('' = none), like the products of a registered list.
const storedReceipt = (r: ScannedReceiptData) => ({ merchant: r.merchant, total_minor: r.total_minor, date: r.date, items: encodeListItems(r.items),
  discount_minor: r.discount_minor, provider: r.provider });
const decodeReceipt = (data: DocumentData, id: string) => ({ ...data, items: decodeListItems(data.items), id,
  created_at: data.created_at instanceof Timestamp ? data.created_at.toDate().toISOString() : data.created_at });
// Shared expenses: people and shares as one string each (sharedExpense.ts, firestore.rules).
const storedSharedGroup = (g: SharedGroupData) => ({ ...sharedGroupFields(g), people: encodePeople(g.people) });
const storedSharedEntry = (e: SharedEntryData) => ({ ...sharedEntryFields(e), shares: encodeShares(e.shares) });
const decodeSharedGroup = (data: DocumentData, id: string) => ({ ...decode(data, id), people: decodePeople(data.people) });
const decodeSharedEntry = (data: DocumentData, id: string) => ({ ...decode(data, id), shares: decodeShares(data.shares) });
// A chat of "AI": messages and entries as one JSON string each (aiChat.ts, firestore.rules).
const decodeChat = (data: DocumentData, id: string) => ({ ...decode(data, id), messages: decodeAiChatField(data.messages), rows: decodeAiChatField(data.rows) });
const storedList = (data: ShoppingListData) => ({ name: data.name, category_id: data.category_id, ...optionalListFields(data), total_minor: data.total_minor, expense_id: data.expense_id });

export function createFirestoreStore(db: Firestore, uid: string): DataStore {
  const trackWrite = trackPendingWrites(typeof window === 'undefined' ? undefined : window);
  const expenses = collection(db, 'users', uid, 'expenses');
  const categories = collection(db, 'users', uid, 'categories');
  const names = collection(db, 'users', uid, 'categoryNames');
  const funds = collection(db, 'users', uid, 'funds');
  const movements = collection(db, 'users', uid, 'movements');
  const lists = collection(db, 'users', uid, 'lists');
  const listItems = collection(db, 'users', uid, 'listItems');
  const merchants = collection(db, 'users', uid, 'merchants');
  const templates = collection(db, 'users', uid, 'templates');
  const receipts = collection(db, 'users', uid, 'receipts');
  const chats = collection(db, 'users', uid, 'chats');
  const sharedGroups = collection(db, 'users', uid, 'sharedGroups');
  const sharedEntries = collection(db, 'users', uid, 'sharedEntries');
  const trips = collection(db, 'users', uid, 'trips');
  // General monthly budget (issue #7): the only document of `settings`.
  const preferredDefaultsRef = doc(db, 'users', uid, 'settings', 'preferredDefaults');
  const budgetRef = doc(db, 'users', uid, 'settings', 'budget');
  const currencyRef = doc(db, 'users', uid, 'settings', 'currency');
  // A personal project whose Rules are older than the document refuses it: that archive can only be in euros, and must keep working.
  const readCurrency = (): Promise<Currency> => getDocFromServer(currencyRef).then((d) => (d.exists() ? parseCurrencySetting(d.data()) : defaultCurrency),
    (reason: unknown) => { if (errorCode(reason) === 'permission-denied') return defaultCurrency; throw reason; });
  const conflict = () => new Error('I dati sono cambiati in un’altra sessione. Riapri la modifica e riprova.');
  // Rename or removal of a merchant (22 November): every expense pointing at `from`, read from the server (offline: refused
  // before any write), changed in groups of 100 transactions on the revisions read (`change` gives the new merchant, null =
  // none). Expenses saved meanwhile with `from` are picked up by reading again; then `finish` (the merchant documents).
  // Not atomic over all groups: an interruption says so, and running it again completes it.
  async function moveMerchantExpenses(from: string, to: string | null, finish: () => Promise<void>) {
    let moved = 0;
    try {
      for (let round = 0; round < 3; round++) {
        const used = await getDocsFromServer(query(expenses, where('merchant_id', '==', from)));
        if (used.empty) break;
        for (let i = 0; i < used.docs.length; i += 100) {
          const group = used.docs.slice(i, i + 100);
          await runTransaction(db, async (tx) => {
            const current = await Promise.all(group.map((d) => tx.get(d.ref)));
            group.forEach((d, index) => { if (!current[index]!.exists() || current[index]!.data()!.revision !== d.data().revision) throw conflict(); });
            group.forEach((d) => tx.update(d.ref, { merchant_id: to ?? deleteField(), revision: d.data().revision + 1, updated_at: serverTimestamp() }));
          });
          moved += group.length;
        }
      }
      await finish();
    } catch (reason) {
      if (moved === 0) throw reason;
      throw new Error('Operazione interrotta: alcune spese sono già aggiornate. Riprova per completarla.');
    }
    return moved;
  }
  // Reads the saved archive from the server for a restore plan. Refuses while writes are pending.
  async function readAll() {
    const [e, c, f, m, l, i, b, s, x] = await Promise.all([getDocsFromServer(expenses), getDocsFromServer(categories), getDocsFromServer(funds), getDocsFromServer(movements),
      getDocsFromServer(lists), getDocsFromServer(listItems), getDocFromServer(budgetRef), getDocsFromServer(merchants), getDocsFromServer(templates)]);
    const [r, g, n, v] = await Promise.all([getDocsFromServer(receipts), getDocsFromServer(sharedGroups), getDocsFromServer(sharedEntries),
      // Rules older than the trips refuse them: that archive has none, and its backups must keep working.
      getDocsFromServer(trips).catch((reason: unknown) => { if (errorCode(reason) === 'permission-denied') return null; throw reason; })]);
    return [parseSnapshot(e, parseSyncedExpense), parseSnapshot(c, parseSyncedCategory), parseSnapshot(f, parseSyncedFund, decodeFund), parseSnapshot(m, parseSyncedMovement),
      parseSnapshot(l, parseSyncedList), parseSnapshot(i, parseSyncedListItem),
      { records: b.exists() ? [readBudget(b.data())!] : [], pending: b.metadata.hasPendingWrites }, parseSnapshot(s, parseMerchant, decodeMerchant),
      parseSnapshot(x, parseSyncedTemplate), parseSnapshot(r, parseScannedReceipt, decodeReceipt),
      parseSnapshot(g, parseSyncedSharedGroup, decodeSharedGroup), parseSnapshot(n, parseSyncedSharedEntry, decodeSharedEntry), v ? parseSnapshot(v, parseSyncedTrip) : { records: [], pending: false }] as const;
  }
  async function readArchive() {
    const [states, currency] = await Promise.all([readAll(), readCurrency()]);
    const [savedExpenses, savedCategories, savedFunds, savedMovements, savedLists, savedItems, savedBudget, savedMerchants, savedTemplates, savedReceipts, savedGroups, savedEntries, savedTrips] = states;
    if (states.some((state) => state.pending)) throw new Error('Attendi le scritture pendenti prima di importare.');
    return { currency, expenses: savedExpenses.records, categories: savedCategories.records, funds: savedFunds.records, movements: savedMovements.records,
      lists: listRecords(savedLists.records, savedItems.records), items: savedItems.records, budget: savedBudget.records[0]?.budgets ?? [], merchants: savedMerchants.records,
      templates: savedTemplates.records, receipts: savedReceipts.records, shared: { groups: savedGroups.records, entries: savedEntries.records }, trips: savedTrips.records };
  }
  // Rules older than a collection refuse it: there is nothing of it to delete.
  const unknownToRules = (reason: unknown) => { if (errorCode(reason) !== 'permission-denied') throw reason; return null; };
  // Everything but categories and settings, then `finish`. Raw documents: an archive that cannot be read is emptied too. Read again until
  // nothing is left, for what another device sends meanwhile. What refers to something goes before it.
  async function emptyArchive(finish: () => Promise<void>) {
    let started = false;
    try {
      for (let round = 0; ; round++) {
        const found = await Promise.all([receipts, expenses, movements, sharedEntries, sharedGroups, listItems, lists, templates, merchants, funds].map((target) => getDocsFromServer(target)));
        const newer = await Promise.all([trips, chats].map((target) => getDocsFromServer(target).catch(unknownToRules)));
        const budget = await getDocFromServer(budgetRef);
        const saved = [...found, ...newer.filter((snapshot) => snapshot !== null)];
        if (saved.some((snapshot) => snapshot.metadata.hasPendingWrites) || budget.metadata.hasPendingWrites) throw new Error('Attendi la fine della sincronizzazione e riprova.');
        const refs = [...saved.flatMap((snapshot) => snapshot.docs.map((d) => d.ref)), ...(budget.exists() ? [budgetRef] : [])];
        if (refs.length === 0) break;
        if (round === 5) throw new Error('Un altro dispositivo sta ancora inviando dati.');
        for (let i = 0; i < refs.length; i += 400) {
          const batch = writeBatch(db);
          for (const ref of refs.slice(i, i + 400)) batch.delete(ref);
          await batch.commit();
          started = true;
        }
      }
      await finish();
    } catch (reason) {
      if (!started) throw reason;
      throw new Error('Operazione interrotta: una parte dei dati è già eliminata. Riprova per completarla.');
    }
  }
  // Checklist edits are plain writes queued by the SDK (they work with a weak signal in a shop): the listener shows them
  // at once and the sync chip until the server has them. A rejected write is reported, never retried by the app.
  const writeErrorHandlers = new Set<(reason: unknown) => void>();
  const queued = (write: Promise<void>) => { void trackWrite(write).catch((reason) => { for (const handler of writeErrorHandlers) handler(reason); }); };
  // A checklist edit always writes its list too: the server refuses it once the list is registered (Rules) or deleted.
  const queuedOnList = (listId: string, write: Promise<void>) => queued(write.catch(async (reason) => {
    const list = await getDocFromServer(doc(lists, listId)).catch(() => null);
    throw list && (!list.exists() || list.data().expense_id !== null) ? new Error(closedListError) : reason;
  }));
  return {
    kind: 'firestore',
    watchExpenses(next: (value: SnapshotState<SyncedExpense>) => void, error: (reason: Error) => void) {
      return onSnapshot(expenses, { includeMetadataChanges: true }, (s) => {
        try { next(parseSnapshot(s, parseSyncedExpense)); } catch (e) { error(e as Error); }
      }, error);
    },
    watchCategories(next: (value: SnapshotState<SyncedCategory>) => void, error: (reason: Error) => void) {
      return onSnapshot(categories, { includeMetadataChanges: true }, (s) => {
        try { next(parseSnapshot(s, parseSyncedCategory)); } catch (e) { error(e as Error); }
      }, error);
    },
    watchMerchants(next: (value: SnapshotState<Merchant>) => void, error: (reason: Error) => void) {
      return onSnapshot(merchants, { includeMetadataChanges: true }, (s) => {
        try { next(parseSnapshot(s, parseMerchant, decodeMerchant)); } catch (e) { error(e as Error); }
      }, error);
    },
    watchTemplates(next: (value: SnapshotState<SyncedTemplate>) => void, error: (reason: Error) => void) {
      return onSnapshot(templates, { includeMetadataChanges: true }, (s) => {
        try { next(parseSnapshot(s, parseSyncedTemplate)); } catch (e) { error(e as Error); }
      }, error);
    },
    watchReceipts(next: (value: SnapshotState<ScannedReceipt>) => void, error: (reason: Error) => void) {
      return onSnapshot(receipts, { includeMetadataChanges: true }, (s) => {
        try { next(parseSnapshot(s, parseScannedReceipt, decodeReceipt)); } catch (e) { error(e as Error); }
      }, error);
    },
    watchChats(next: (value: SnapshotState<AiChat>) => void, error: (reason: Error) => void) {
      return onSnapshot(chats, { includeMetadataChanges: true }, (s) => {
        try { next(parseSnapshot(s, parseAiChat, decodeChat)); } catch (e) { error(e as Error); }
      }, error);
    },
    saveChat(id, data, exists) {
      const fields = { ...storedAiChat(aiChatData(data.messages, data.rows, false)), updated_at: serverTimestamp() };
      queued(exists ? updateDoc(doc(chats, id), fields) : setDoc(doc(chats, id), { ...fields, created_at: serverTimestamp() }));
    },
    removeChats(ids) {
      for (let i = 0; i < ids.length; i += 400) {
        const batch = writeBatch(db);
        for (const id of ids.slice(i, i + 400)) batch.delete(doc(chats, id));
        queued(batch.commit());
      }
    },
    watchSharedGroups(next: (value: SnapshotState<SyncedSharedGroup>) => void, error: (reason: Error) => void) {
      return onSnapshot(sharedGroups, { includeMetadataChanges: true }, (s) => {
        try { next(parseSnapshot(s, parseSyncedSharedGroup, decodeSharedGroup)); } catch (e) { error(e as Error); }
      }, error);
    },
    watchSharedEntries(next: (value: SnapshotState<SyncedSharedEntry>) => void, error: (reason: Error) => void) {
      return onSnapshot(sharedEntries, { includeMetadataChanges: true }, (s) => {
        try { next(parseSnapshot(s, parseSyncedSharedEntry, decodeSharedEntry)); } catch (e) { error(e as Error); }
      }, error);
    },
    watchTrips(next: (value: SnapshotState<SyncedTrip>) => void, error: (reason: Error) => void) {
      return onSnapshot(trips, { includeMetadataChanges: true }, (s) => {
        try { next(parseSnapshot(s, parseSyncedTrip)); } catch (e) { error(e as Error); }
      }, error);
    },
    async saveTrip(id: string, data: TripData, previous?: SyncedTrip) {
      // Read before the transaction: an expense saved meanwhile keeps its own currency and counts as paid in the archive's.
      const used = previous !== undefined && previous.currency !== data.currency && !(await getDocsFromServer(query(expenses, where('trip_id', '==', id), limit(1)))).empty;
      await runTransaction(db, async (tx) => {
        const ref = doc(trips, id);
        const current = await tx.get(ref);
        const saved = current.exists() ? parseSyncedTrip(decode(current.data(), id)) : null;
        if (!previous && saved && sameTripData(saved, data)) return;
        if (previous ? saved?.revision !== previous.revision : current.exists()) throw conflict();
        const fields = tripFields(checkTrip(data, saved, used));
        if (saved) tx.update(ref, { ...fields, ...(fields.country ? {} : { country: deleteField() }), ...(fields.fixed_rate ? {} : { fixed_rate: deleteField() }), revision: saved.revision + 1, updated_at: serverTimestamp() });
        else tx.set(ref, { ...fields, created_at: serverTimestamp(), updated_at: serverTimestamp(), revision: 1 });
      });
    },
    async removeTrip(previous: SyncedTrip) {
      await runTransaction(db, async (tx) => {
        const ref = doc(trips, previous.id);
        const current = await tx.get(ref);
        if (!current.exists() || current.data().revision !== previous.revision) throw conflict();
        tx.delete(ref);
      });
    },
    async saveSharedGroup(id: string, data: SharedGroupData, previous?: SyncedSharedGroup) {
      // Read before the transaction. Every entry write also touches its group, so one saved meanwhile changes the revision.
      const entries = previous ? parseSnapshot(await getDocsFromServer(query(sharedEntries, where('group_id', '==', id))), parseSyncedSharedEntry, decodeSharedEntry).records : [];
      await runTransaction(db, async (tx) => {
        const ref = doc(sharedGroups, id);
        const current = await tx.get(ref);
        const saved = current.exists() ? parseSyncedSharedGroup(decodeSharedGroup(current.data(), id)) : null;
        if (!previous && saved && sameSharedGroupData(saved, data)) return;
        if (previous ? saved?.revision !== previous.revision : current.exists()) throw conflict();
        const fields = storedSharedGroup(checkSharedGroup(data, saved, entries));
        if (saved) tx.update(ref, { ...fields, revision: saved.revision + 1, updated_at: serverTimestamp() });
        else tx.set(ref, { ...fields, created_at: serverTimestamp(), updated_at: serverTimestamp(), revision: 1 });
      });
    },
    // The group first, on the revision seen: from then on no entry can be added to it. Its entries follow in groups; any left by
    // an interruption belong to no group and count nowhere.
    async removeSharedGroup(previous: SyncedSharedGroup) {
      await runTransaction(db, async (tx) => {
        const ref = doc(sharedGroups, previous.id);
        const current = await tx.get(ref);
        if (!current.exists() || current.data().revision !== previous.revision) throw conflict();
        tx.delete(ref);
      });
      try {
        const left = await getDocsFromServer(query(sharedEntries, where('group_id', '==', previous.id)));
        for (let i = 0; i < left.docs.length; i += 400) {
          const batch = writeBatch(db);
          for (const entry of left.docs.slice(i, i + 400)) batch.delete(entry.ref);
          await batch.commit();
        }
      } catch { /* the group is gone: its entries are ignored everywhere */ }
    },
    async saveSharedEntry(id: string, data: SharedEntryData, previous?: SyncedSharedEntry) {
      await runTransaction(db, async (tx) => {
        const ref = doc(sharedEntries, id);
        const groupRef = doc(sharedGroups, data.group_id);
        const [current, currentGroup] = [await tx.get(ref), await tx.get(groupRef)];
        const saved = current.exists() ? parseSyncedSharedEntry(decodeSharedEntry(current.data(), id)) : null;
        if (!previous && saved && sameSharedEntryData(saved, data)) return;
        if (previous ? saved?.revision !== previous.revision : current.exists()) throw conflict();
        const group = currentGroup.exists() ? parseSyncedSharedGroup(decodeSharedGroup(currentGroup.data(), currentGroup.id)) : null;
        const fields = storedSharedEntry(checkSharedEntry(data, group));
        if (saved) tx.update(ref, { ...fields, ...(saved.merchant && !fields.merchant ? { merchant: deleteField() } : {}), revision: saved.revision + 1, updated_at: serverTimestamp() });
        else tx.set(ref, { ...fields, created_at: serverTimestamp(), updated_at: serverTimestamp(), revision: 1 });
        tx.update(groupRef, { revision: group!.revision + 1, updated_at: serverTimestamp() });
      });
    },
    async removeSharedEntry(previous: SyncedSharedEntry, repayments: readonly SyncedSharedEntry[] = []) {
      const removed = [previous, ...repayments];
      await runTransaction(db, async (tx) => {
        const current = await Promise.all(removed.map(({ id }) => tx.get(doc(sharedEntries, id))));
        if (current.some((found, i) => !found.exists() || found.data().revision !== removed[i]!.revision)) throw conflict();
        for (const { id } of removed) tx.delete(doc(sharedEntries, id));
      });
    },
    async createQuickBatch(rows, chat) {
      const fields = chat && storedAiChat(aiChatData(chat.data.messages, chat.data.rows, true));
      await runTransaction(db, async tx => {
        const refs = rows.map(row => doc('shared' in row ? sharedEntries : expenses, row.id));
        const ids = new Set(rows.flatMap(row => 'shared' in row ? [row.shared.group_id] : []));
        const snapshots = await Promise.all(refs.map(ref => tx.get(ref)));
        const savedChat = chat && await tx.get(doc(chats, chat.id));
        const wasRegistered = savedChat?.exists() === true && savedChat.data().registered === true;
        // Merchants used for the first time, once each; one saved meanwhile keeps its name.
        const created = new Map(rows.flatMap(row => 'request' in row && row.merchant ? [[row.merchant.id, row.merchant] as const] : []));
        for (const id of [...created.keys()]) if ((await tx.get(doc(merchants, id))).exists()) created.delete(id);
        const groups = new Map<string, SyncedSharedGroup>();
        for (const id of ids) {
          const snap = await tx.get(doc(sharedGroups, id));
          const group = snap.exists() && parseSyncedSharedGroup(decodeSharedGroup(snap.data(), id));
          if (!group) throw conflict();
          groups.set(id, group);
        }
        const existing = snapshots.map((s, i) => s.exists()
          ? ('shared' in rows[i]! ? decodeSharedEntry : decode)(s.data(), s.id) : null);
        const missing = checkBatch(rows, existing, groups);
        if (missing && wasRegistered) throw new Error(chatAlreadyRegistered);
        if (chat && fields && !wasRegistered) {
          const ref = doc(chats, chat.id);
          if (savedChat?.exists()) tx.update(ref, { ...fields, updated_at: serverTimestamp() });
          else tx.set(ref, { ...fields, created_at: serverTimestamp(), updated_at: serverTimestamp() });
        }
        if (!missing) return;
        rows.forEach((row, i) => {
          const stamp = { created_at: serverTimestamp(), updated_at: serverTimestamp(), revision: 1 };
          if ('shared' in row) tx.set(refs[i]!, { ...storedSharedEntry(row.shared), ...stamp });
          else {
            const { expense_id, ...data } = row.request;
            tx.set(refs[i]!, { ...stored(data), ...stamp });
            // The scanned receipt never exists without its expense.
            if (row.receipt) tx.set(doc(receipts, row.id), { ...storedReceipt(scannedReceiptFields(row.receipt)), created_at: serverTimestamp() });
          }
        });
        for (const merchant of created.values()) tx.set(doc(merchants, merchant.id), storedMerchant(merchant));
        for (const group of groups.values()) tx.update(doc(sharedGroups, group.id), { revision: group.revision + 1, updated_at: serverTimestamp() });
      });
    },
    async confirmExpense(request: ExpenseRequest) {
      const saved = await getDocFromServer(doc(expenses, request.expense_id));
      const record = saved.exists() ? parseSyncedExpense(decode(saved.data(), saved.id)) : null;
      const { expense_id, ...data } = request;
      if (!record || Object.entries(data).some(([key, value]) => !sameFieldValue(record[key as keyof ExpenseData], value))) throw new Error('Spesa non ancora confermata dal server. Attendi la riconnessione.');
      return { expense_id, created_at: record.created_at };
    },
    async createExpense(request: ExpenseRequest, merchant?: Merchant | null) {
      if (!parseExpenseRequest(request, new Date())) throw new Error('Spesa non valida.');
      const { expense_id, ...data } = request;
      const created = checkNewMerchant(data, merchant);
      // One stable document ID; SDK owns the queue/retries. No application retry queue. A new merchant goes in the same
      // batch (queued offline like the expense, all or nothing); its ID is its name key, so a merchant created meanwhile
      // elsewhere is the same document, never a duplicate.
      const batch = writeBatch(db);
      batch.set(doc(expenses, expense_id), { ...stored(data), created_at: serverTimestamp(), updated_at: serverTimestamp(), revision: 1 });
      if (created) batch.set(doc(merchants, created.id), storedMerchant(created));
      await trackWrite(batch.commit());
      const saved = await getDocFromServer(doc(expenses, expense_id));
      const record = saved.exists() ? parseSyncedExpense(decode(saved.data(), saved.id)) : null;
      if (!record || Object.entries(data).some(([key, value]) => !sameFieldValue(record[key as keyof ExpenseData], value))) throw new Error('Conferma non valida.');
      return { expense_id, created_at: record.created_at };
    },
    async updateExpense(previous: SyncedExpense, data: ExpenseData, merchant?: Merchant | null) {
      if (!parseExpenseRequest({ ...data, expense_id: previous.id }, new Date())) throw new Error('Spesa non valida.');
      const timingError = trialTimingError(previous, data, civilToday());
      if (timingError) throw new Error(timingError);
      const created = checkNewMerchant(data, merchant);
      await runTransaction(db, async (tx) => {
        const ref = doc(expenses, previous.id);
        const current = await tx.get(ref);
        // A merchant saved meanwhile (other device) keeps its name: only a missing one is created.
        const existing = created ? await tx.get(doc(merchants, created.id)) : null;
        if (!current.exists() || current.data().revision !== previous.revision) throw conflict();
        if (created && !existing?.exists()) tx.set(doc(merchants, created.id), storedMerchant(created));
        tx.update(ref, { ...stored(data), ...(data.status_changes.length ? {} : { status_changes: deleteField() }), ...(data.fund_id ? {} : { fund_id: deleteField() }),
          ...(data.merchant_id ? {} : { merchant_id: deleteField() }), ...(data.trip_id ? {} : { trip_id: deleteField() }), ...(data.original ? {} : { original: deleteField() }),
          ...(data.list_id ? {} : { list_id: deleteField(), list_items: deleteField() }), ...(data.skipped_payments?.length ? {} : { skipped_payments: deleteField() }),
          revision: previous.revision + 1, updated_at: serverTimestamp() });
      });
    },
    // The linked list stays archived.
    async removeExpense(previous: SyncedExpense) {
      await runTransaction(db, async (tx) => {
        const ref = doc(expenses, previous.id);
        const current = await tx.get(ref);
        if (!current.exists() || current.data().revision !== previous.revision) throw conflict();
        tx.delete(ref);
        // Its scanned receipt goes with it (deleting a missing document is allowed).
        tx.delete(doc(receipts, previous.id));
      });
    },
    async createMerchant(name: string) {
      const created = newMerchant(name);
      if (typeof created === 'string') throw new Error(created);
      await runTransaction(db, async (tx) => {
        const ref = doc(merchants, created.id);
        if ((await tx.get(ref)).exists()) throw new Error('Esiste già un esercente con questo nome.');
        tx.set(ref, storedMerchant(created));
      });
    },
    async renameMerchant(merchant: Merchant, name: string) {
      const target = renamedMerchant(name);
      if (typeof target === 'string') throw new Error(target);
      if (target.id === merchant.id) {
        await runTransaction(db, async (tx) => {
          const current = await tx.get(doc(merchants, merchant.id));
          if (!current.exists()) throw conflict();
          tx.set(current.ref, storedMerchant(target));
        });
        return 0;
      }
      // The new merchant first (it exists, or takes the typed name), so that no expense ever points at a missing one.
      await setDoc(doc(merchants, target.id), storedMerchant(target));
      return moveMerchantExpenses(merchant.id, target.id, () => deleteDoc(doc(merchants, merchant.id)));
    },
    async removeMerchant(merchant: Merchant) {
      return moveMerchantExpenses(merchant.id, null, () => deleteDoc(doc(merchants, merchant.id)));
    },
    // Read from the server (offline: refused before any delete), then batches of 400: not atomic over the whole archive, so
    // an interruption says so and running it again finishes the job.
    async removeAllExpenses() {
      const [saved, scanned] = await Promise.all([getDocsFromServer(expenses), getDocsFromServer(receipts)]);
      // Receipts first: an interruption never leaves a receipt without its expense.
      const refs = [...scanned.docs.map((d) => d.ref), ...saved.docs.map((d) => d.ref)];
      try {
        for (let i = 0; i < refs.length; i += 400) {
          const batch = writeBatch(db);
          for (const ref of refs.slice(i, i + 400)) batch.delete(ref);
          await batch.commit();
        }
      } catch {
        throw new Error('Eliminazione interrotta: alcune spese potrebbero essere già eliminate. Riprova.');
      }
      return saved.docs.length;
    },
    async saveCategory(id: string, name: string, icon: CategoryIcon | null, previous?: SyncedCategory) {
      const label = normalizeCategoryName(name);
      const validation = categoryNameError(label, []);
      if (validation) throw new Error(validation);
      const name_key = categoryNameKey(label);
      await runTransaction(db, async (tx) => {
        const ref = doc(categories, id);
        const current = await tx.get(ref);
        const lock = await tx.get(doc(names, name_key));
        if (previous ? !current.exists() || current.data().revision !== previous.revision : current.exists()) throw conflict();
        if (lock.exists() && lock.data().category_id !== id) throw new Error('Esiste già una categoria con questo nome.');
        if (previous && previous.name_key !== name_key) tx.delete(doc(names, previous.name_key));
        tx.set(doc(names, name_key), { category_id: id });
        tx.set(ref, { label, icon, name_key, revision: (previous?.revision ?? 0) + 1, updated_at: serverTimestamp() });
      });
    },
    async removeCategory(previous: SyncedCategory) {
      await runTransaction(db, async (tx) => {
        const ref = doc(categories, previous.id);
        const current = await tx.get(ref);
        if (!current.exists() || current.data().revision !== previous.revision) throw conflict();
        tx.delete(ref);
        tx.delete(doc(names, previous.name_key));
      });
    },
    watchFunds(next: (value: SnapshotState<SyncedFund>) => void, error: (reason: Error) => void) {
      return onSnapshot(funds, { includeMetadataChanges: true }, (s) => {
        try { next(parseSnapshot(s, parseSyncedFund, decodeFund)); } catch (e) { error(e as Error); }
      }, error);
    },
    watchMovements(next: (value: SnapshotState<SyncedMovement>) => void, error: (reason: Error) => void) {
      return onSnapshot(movements, { includeMetadataChanges: true }, (s) => {
        try { next(parseSnapshot(s, parseSyncedMovement)); } catch (e) { error(e as Error); }
      }, error);
    },
    watchPreferredDefaults(next, error) {
      return onSnapshot(preferredDefaultsRef, { includeMetadataChanges: true }, (snapshot) => {
        if (snapshot.metadata.hasPendingWrites) return;
        try {
          if (snapshot.exists()) next(parsePreferredDefaults(snapshot.data()));
          else if (!snapshot.metadata.fromCache) next(null);
        } catch (reason) { error(reason as Error); }
      }, error);
    },
    async savePreferredDefaults(patch, legacy) {
      await runTransaction(db, async (tx) => {
        const current = await tx.get(preferredDefaultsRef);
        if (current.exists() && Object.keys(patch).length === 0) return;
        const defaults = parsePreferredDefaults({ ...(current.exists() ? parsePreferredDefaults(current.data()) : legacy), ...patch });
        tx.set(preferredDefaultsRef, defaults);
      });
    },
    watchCurrency(next, error) {
      return onSnapshot(currencyRef, { includeMetadataChanges: true }, (s) => {
        try { next({ saved: s.exists() ? parseCurrencySetting(s.data()) : null, confirmed: !s.metadata.fromCache && !s.metadata.hasPendingWrites }); }
        catch (e) { error(e as Error); }
      }, (reason) => { if (errorCode(reason) === 'permission-denied') next({ saved: null, confirmed: false, refused: true }); else error(reason); });
    },
    async saveCurrency(currency) {
      const current = await readArchive();
      if (current.currency !== currency && hasAmounts(current)) throw new Error(currencyLocked);
      await runTransaction(db, async (tx) => { tx.set(currencyRef, { currency }); });
    },
    async startOver(currency) {
      if (!mainCurrencies.includes(currency)) throw new Error('Valuta dell’archivio non riconosciuta: aggiorna Nummo.');
      // Refused here, before any deletion, by Rules that do not know the document.
      await getDocFromServer(currencyRef);
      await emptyArchive(async () => {
        await runTransaction(db, async (tx) => {
          const preferred = await tx.get(preferredDefaultsRef);
          if (preferred.exists()) tx.set(preferredDefaultsRef, { ...parsePreferredDefaults(preferred.data()), fund: '' });
          tx.set(currencyRef, { currency });
        });
      });
    },
    async erase(clearDevice) {
      // Check support before clearing anything. Older Rules without rooms can still reset.
      const boundary = doc(db, 'users', uid, 'settings', 'roomReset');
      const supported = await getDocFromServer(boundary).catch(unknownToRules);
      if (!supported && await getDocsFromServer(collection(db, 'rooms')).catch(unknownToRules)) {
        throw new Error('Aggiorna le regole Firebase prima del ripristino.');
      }
      await emptyArchive(async () => {
        await deleteDoc(currencyRef).catch(unknownToRules);
        await runTransaction(db, async (tx) => { if ((await tx.get(preferredDefaultsRef)).exists()) tx.set(preferredDefaultsRef, emptyPreferredDefaults); });
        // Emptied, not deleted: a missing profile would be filled again by another device that still has one.
        await setDoc(profileRef(db, uid), emptyProfile).catch(unknownToRules);
        // Last: an archive without categories and expenses is given the default ones.
        const [savedCategories, savedNames] = await Promise.all([getDocsFromServer(categories), getDocsFromServer(names)]);
        // Each lock goes with its category (Rules: one existsAfter per category, at most 20 for a group).
        for (let i = 0; i < savedCategories.docs.length; i += 8) {
          const batch = writeBatch(db);
          for (const d of savedCategories.docs.slice(i, i + 8)) { batch.delete(d.ref); batch.delete(doc(names, d.data().name_key)); }
          await batch.commit();
        }
        const keys = new Set(savedCategories.docs.map((d) => d.data().name_key));
        const orphans = savedNames.docs.filter((d) => !keys.has(d.id));
        for (let i = 0; i < orphans.length; i += 8) {
          const batch = writeBatch(db);
          for (const d of orphans.slice(i, i + 8)) batch.delete(d.ref);
          await batch.commit();
        }
        // The server commit, independent of civil dates, is common to all the owner's devices.
        if (supported) await setDoc(boundary, { at: serverTimestamp() });
      });
      clearDevice();
    },
    // General monthly budget (issue #7): a single document, absent until the first budget is set.
    watchBudget(next: (value: BudgetSnapshot) => void, error: (reason: Error) => void) {
      return onSnapshot(budgetRef, { includeMetadataChanges: true }, (s) => {
        try { next({ budget: s.exists() ? readBudget(s.data({ serverTimestamps: 'estimate' })) : null, fromCache: s.metadata.fromCache, pending: s.metadata.hasPendingWrites }); }
        catch (e) { error(e as Error); }
      }, error);
    },
    // Writes the schedule in a transaction on the revision seen when the editor opened (a first save requires no document).
    async saveBudget(budgets: readonly BudgetChange[], previous: SyncedBudget | null) {
      if (!parseSyncedBudget({ budgets, revision: 1, updated_at: '2000-01-01T00:00:00.000Z' })) throw new Error('Budget non valido.');
      await runTransaction(db, async (tx) => {
        const current = await tx.get(budgetRef);
        if (previous ? !current.exists() || current.data().revision !== previous.revision : current.exists()) throw conflict();
        tx.set(budgetRef, { budgets: encodeBudgets(budgets), revision: (previous?.revision ?? 0) + 1, updated_at: serverTimestamp() });
      });
    },
    // Create (no `previous`) or update a fund in a transaction on the revision seen when the editor opened.
    async saveFund(id: string, data: FundData, previous?: SyncedFund) {
      if (!parseFundData({ ...data })) throw new Error('Fondo non valido.');
      if (previous && previous.start_date !== data.start_date) throw new Error('La data di inizio di un fondo non si può cambiare.');
      // Names used on the server now (another device's included). Two devices at the same instant can still pass: a backup reads both.
      // A fund that keeps its name is never refused: two saved with the same one can still be edited and archived.
      const nameError = previous?.name === data.name ? null : fundNameError(data.name, parseSnapshot(await getDocsFromServer(funds), parseSyncedFund, decodeFund).records, id);
      if (nameError) throw new Error(nameError);
      await runTransaction(db, async (tx) => {
        const ref = doc(funds, id);
        const current = await tx.get(ref);
        if (previous ? !current.exists() || current.data().revision !== previous.revision : current.exists()) throw conflict();
        if (previous) tx.update(ref, { ...storedFund(data), revision: previous.revision + 1, updated_at: serverTimestamp() });
        else tx.set(ref, { ...storedFund(data), created_at: serverTimestamp(), updated_at: serverTimestamp(), revision: 1 });
      });
    },
    // With its incomes: groups of 400, the fund in the last one, so an interruption leaves the fund there and can be repeated. The
    // expenses keep the ID of a fund that is gone, which reads as no fund.
    async removeFund(previous: SyncedFund, removed: readonly SyncedMovement[] = []) {
      const ref = doc(funds, previous.id);
      for (let i = 0; i === 0 || i < removed.length; i += 400) {
        const group = removed.slice(i, i + 400);
        await runTransaction(db, async (tx) => {
          const [current, ...found] = await Promise.all([ref, ...group.map((m) => doc(movements, m.id))].map((target) => tx.get(target)));
          if (!current!.exists() || current!.data().revision !== previous.revision) throw conflict();
          group.forEach((movement, index) => {
            const saved = found[index]!.exists() ? parseSyncedMovement(decode(found[index]!.data()!, movement.id)) : null;
            if (!saved || !sameMovementData(saved, movement)) throw conflict();
          });
          for (const movement of group) tx.delete(doc(movements, movement.id));
          if (i + 400 >= removed.length) tx.delete(ref);
        });
      }
    },
    // One document per income or transfer, created in a server transaction with the ID chosen when the dialog opened:
    // repeating the same request after an uncertain outcome finds it and never writes a second movement.
    async createMovement(id: string, data: MovementData) {
      if (!parseMovementData({ ...data })) throw new Error('Movimento non valido.');
      await runTransaction(db, async (tx) => {
        const ref = doc(movements, id);
        const current = await tx.get(ref);
        if (current.exists()) {
          const saved = parseSyncedMovement(decode(current.data(), current.id));
          if (!saved || !sameMovementData(saved, data)) throw conflict();
          return;
        }
        tx.set(ref, { ...movementFields(data), created_at: serverTimestamp() });
      });
    },
    // No revision on a movement: what the editor opened must still be what is saved. Repeating a change already saved is not a conflict.
    async updateMovement(previous: SyncedMovement, data: MovementData) {
      if (!parseMovementData({ ...data }) || data.kind !== previous.kind) throw new Error('Movimento non valido.');
      await runTransaction(db, async (tx) => {
        const ref = doc(movements, previous.id);
        const current = await tx.get(ref);
        const saved = current.exists() ? parseSyncedMovement(decode(current.data(), current.id)) : null;
        if (!saved) throw conflict();
        if (sameMovementData(saved, data)) return;
        if (!sameMovementData(saved, previous)) throw conflict();
        tx.update(ref, movementFields(data));
      });
    },
    async removeMovement(previous: SyncedMovement) {
      await runTransaction(db, async (tx) => {
        const ref = doc(movements, previous.id);
        const current = await tx.get(ref);
        const saved = current.exists() ? parseSyncedMovement(decode(current.data(), current.id)) : null;
        if (!saved || !sameMovementData(saved, previous)) throw conflict();
        tx.delete(ref);
      });
    },
    // Explicit migration: assign a fund to expenses saved without one. Groups of 100 transactions, each on the
    // revisions seen; an expense changed meanwhile stops the group (earlier groups stay assigned, repeat to finish).
    // `shared`: the shared ones whose fund was deleted.
    async assignFund(records: readonly SyncedExpense[], fundId: string, shared: readonly SyncedSharedEntry[] = []) {
      const all = [...records.map(({ id, revision }) => ({ ref: doc(expenses, id), revision })), ...shared.map(({ id, revision }) => ({ ref: doc(sharedEntries, id), revision }))];
      let done = 0;
      for (let i = 0; i < all.length; i += 100) {
        const group = all.slice(i, i + 100);
        await runTransaction(db, async (tx) => {
          const current = await Promise.all(group.map((r) => tx.get(r.ref)));
          group.forEach((r, index) => { if (!current[index]!.exists() || current[index]!.data()!.revision !== r.revision) throw conflict(); });
          group.forEach((r) => tx.update(r.ref, { fund_id: fundId, revision: r.revision + 1, updated_at: serverTimestamp() }));
        });
        done += group.length;
      }
      return done;
    },
    watchLists(next: (value: SnapshotState<SyncedList>) => void, error: (reason: Error) => void) {
      return onSnapshot(lists, { includeMetadataChanges: true }, (s) => {
        try { next(parseSnapshot(s, parseSyncedList)); } catch (e) { error(e as Error); }
      }, error);
    },
    watchListItems(next: (value: SnapshotState<SyncedListItem>) => void, error: (reason: Error) => void) {
      return onSnapshot(listItems, { includeMetadataChanges: true }, (s) => {
        try { next(parseSnapshot(s, parseSyncedListItem)); } catch (e) { error(e as Error); }
      }, error);
    },
    // Receives the outcome of queued checklist writes rejected by the server (Rules, permissions).
    onQueuedWriteError(handler: (reason: unknown) => void) { writeErrorHandlers.add(handler); return () => { writeErrorHandlers.delete(handler); }; },
    // New list (optionally with items: duplicate, products not bought) in one batch, so it never appears half-made.
    createList(id: string, data: Pick<ShoppingListData, 'name' | 'category_id' | 'fund_id' | 'unchecked' | 'total_mode'>, items: readonly { name: string; position: number; price_minor?: number | null }[] = []) {
      const list = { name: normalizeListText(data.name), category_id: data.category_id, ...optionalListFields(data), total_minor: null, expense_id: null };
      if (listNameError(list.name) || !parseListData(list) || items.some((i) => itemNameError(i.name))) throw new Error('Lista non valida.');
      const batch = writeBatch(db);
      batch.set(doc(lists, id), { ...list, created_at: serverTimestamp(), updated_at: serverTimestamp() });
      for (const item of items) batch.set(doc(listItems, crypto.randomUUID()), { list_id: id, name: normalizeListText(item.name), checked: false, position: item.position, ...listPriceFields(item) });
      queued(batch.commit());
    },
    updateList(list: SyncedList, change: Partial<Pick<ShoppingListData, 'name' | 'category_id' | 'fund_id' | 'unchecked' | 'total_mode' | 'total_minor'>>) {
      const patch = listPatch(list, change);
      if (list.expense_id !== null || !parseListData({ ...storedList(list), ...patch })) throw new Error('Lista non valida.');
      if (Object.keys(patch).length === 0) return;
      queuedOnList(list.id, updateDoc(doc(lists, list.id), { ...patch, updated_at: serverTimestamp() }));
    },
    removeList(list: SyncedList, items: readonly SyncedListItem[]) {
      const batch = writeBatch(db);
      batch.delete(doc(lists, list.id));
      for (const item of items) if (item.list_id === list.id) batch.delete(doc(listItems, item.id));
      // Products added elsewhere and not seen here: no edit can add more once the server has deleted the list. The list is
      // already gone, so a failure here is not reported: products left behind stay hidden and a restore replaces them.
      const removeLeft = async () => {
        const left = await getDocsFromServer(query(listItems, where('list_id', '==', list.id)));
        if (left.empty) return;
        const rest = writeBatch(db);
        for (const item of left.docs) rest.delete(item.ref);
        await rest.commit();
      };
      queued(batch.commit().then(() => removeLeft().catch(() => undefined)));
    },
    addListItem(listId: string, name: string, position: number, priceMinor?: number | null) {
      const item = { list_id: listId, name: normalizeListText(name), checked: false, position, ...listPriceFields({ price_minor: priceMinor }) };
      if (!parseSyncedListItem({ ...item, id: crypto.randomUUID() })) throw new Error('Prodotto non valido.');
      const batch = writeBatch(db);
      batch.set(doc(listItems, crypto.randomUUID()), item);
      batch.update(doc(lists, listId), { updated_at: serverTimestamp() });
      queuedOnList(listId, batch.commit());
    },
    updateListItem(item: SyncedListItem, change: Partial<Pick<SyncedListItem, 'name' | 'checked' | 'price_minor'>>) {
      const patch = listItemPatch(item, change);
      if (Object.keys(patch).length === 0) return;
      const batch = writeBatch(db);
      batch.update(doc(listItems, item.id), patch);
      batch.update(doc(lists, item.list_id), { updated_at: serverTimestamp() });
      queuedOnList(item.list_id, batch.commit());
    },
    removeListItem(item: SyncedListItem) {
      const batch = writeBatch(db);
      batch.delete(doc(listItems, item.id));
      batch.update(doc(lists, item.list_id), { updated_at: serverTimestamp() });
      queuedOnList(item.list_id, batch.commit());
    },
    saveTemplate(id: string, data: TemplateData, previous?: SyncedTemplate) {
      const fields = templateFields(data);
      if (!parseTemplateData({ ...fields })) throw new Error('Template non valido.');
      const ref = doc(templates, id);
      if (!previous) {
        queued(setDoc(ref, { ...fields, created_at: serverTimestamp(), updated_at: serverTimestamp() }));
        return;
      }
      const patch = templatePatch(previous, fields);
      if (Object.keys(patch).length > 0) queued(updateDoc(ref, { ...patch, updated_at: serverTimestamp() }));
    },
    removeTemplate(template: SyncedTemplate) { queued(deleteDoc(doc(templates, template.id))); },
    removeReceipt(receipt: ScannedReceipt) { queued(deleteDoc(doc(receipts, receipt.id))); },
    // Registers a list: ONE server transaction creates the expense (ID chosen on the first attempt) and archives
    // the list. Repeating it after an uncertain outcome finds the same expense and does nothing; a list already registered
    // (other device, double press) is refused, so a purchase is never counted twice.
    async registerList(list: SyncedList, expenseId: string, data: ExpenseData, itemId: string, unchecked: UncheckedMode = 'include') {
      if (data.list_id !== list.id || data.recurrence !== null || !parseExpenseRequest({ ...data, expense_id: expenseId }, new Date())) throw new Error('Spesa non valida.');
      await runTransaction(db, async (tx) => {
        const listRef = doc(lists, list.id);
        const expenseRef = doc(expenses, expenseId);
        const [currentList, currentExpense] = [await tx.get(listRef), await tx.get(expenseRef)];
        if (currentExpense.exists()) {
          const saved = parseSyncedExpense(decode(currentExpense.data(), currentExpense.id));
          if (saved && currentList.exists() && currentList.data().expense_id === expenseId
            && Object.entries(data).every(([key, value]) => sameFieldValue(saved[key as keyof ExpenseData], value))) return;
          throw conflict();
        }
        if (!currentList.exists()) throw new Error('La lista non esiste più.');
        if (currentList.data().expense_id !== null) throw new Error('Questa lista è già stata registrata come spesa.');
        const item = await tx.get(doc(listItems, itemId));
        if (item.data()?.list_id !== list.id) throw new Error('La lista è vuota o i prodotti sono cambiati.');
        const savedList = currentList.data();
        if ((savedList.total_mode ?? 'simple') !== (list.total_mode ?? 'simple')) throw conflict();
        if (savedList.total_mode === 'automatic') {
          // Item writes also touch the parent, so concurrent inserts, edits and removals retry this transaction.
          const currentItems = await getDocsFromServer(query(listItems, where('list_id', '==', list.id)));
          const records = parseSnapshot(currentItems, parseSyncedListItem).records;
          checkAutomaticListTotal(records, savedList.unchecked ?? unchecked, data.amount_minor, data.list_items);
        }
        tx.set(expenseRef, { ...stored(data), created_at: serverTimestamp(), updated_at: serverTimestamp(), revision: 1 });
        tx.update(listRef, { expense_id: expenseId, total_minor: data.amount_minor, updated_at: serverTimestamp() });
      });
    },
    async exportSnapshot() {
      // Server-only: never label an incomplete offline cache as a complete backup.
      const [states, currency] = await Promise.all([readAll(), readCurrency()]);
      const [expenseState, categoryState, fundState, movementState, listState, itemState, budgetState, merchantState, templateState, receiptState, groupState, entryState, tripState] = states;
      if (states.some((state) => state.pending)) throw new Error('Attendi la sincronizzazione prima di esportare.');
      return { currency, expenses: expenseState.records, categories: categoryState.records, funds: fundState.records, movements: movementState.records,
        lists: listRecords(listState.records, itemState.records), budget: budgetState.records[0]?.budgets ?? [], merchants: merchantState.records,
        templates: templateState.records, receipts: receiptState.records, shared: { groups: groupState.records, entries: entryState.records }, trips: tripState.records };
    },
    // Preview for the import dialog: what each mode would do, computed on the current server data. No writes.
    async previewImport(data: ImportData) {
      const current = await readArchive();
      return { merge: planImport(data, current, 'merge'), replace: planImport(data, current, 'replace') };
    },
    // 'merge' only adds (identical items skipped; any conflict blocks the whole import before the first write).
    // 'replace' makes the archive equal to the file: it removes saved items that differ from the file, then adds the rest.
    // Nothing is written until the file and the plan have been validated against the server data.
    async importRecords(records: readonly ExpenseRecord[], categoryRecords: readonly Category[], mode: ImportMode = 'merge', fundRecords: readonly Fund[] = [], movementRecords: readonly Movement[] = [], shoppingLists: readonly ShoppingListRecord[] = [], generalBudget: readonly BudgetChange[] = [], merchantRecords: readonly Merchant[] = [], templateRecords: readonly TemplateRecord[] = [], receiptRecords: readonly ScannedReceipt[] = [], recovery, sharedRecords?: SharedArchive, currency?: Currency, tripRecords?: readonly Trip[]) {
      const valid = validateBackupData(records, categoryRecords, fundRecords, movementRecords, shoppingLists, generalBudget, merchantRecords, templateRecords, receiptRecords, sharedRecords, tripRecords);
      const checked = currency ? withCurrency(valid, currency) : valid;
      if (createdAhead(checked)) throw new Error('Il file contiene dati creati dopo l’ora di questo dispositivo: controlla data e ora, poi riprova. Nessuna modifica.');
      if (mode === 'replace' && !recovery) throw new Error('Verifica una copia di recupero prima di sostituire i dati.');
      const current = await readArchive();
      if (mode === 'replace' && recovery && makeBackup(current, new Date(recovery.at)) !== recovery.json) {
        throw new Error('L’archivio è cambiato dopo la copia di recupero. Scarica e verifica una nuova copia prima di sostituire i dati.');
      }
      const plan = planImport(checked, current, mode);
      if (plan.conflicts.length > 0) throw new Error(`Importazione bloccata: ${plan.conflicts.length} elementi diversi dai dati salvati. Nessuna modifica.`);
      if (mode === 'replace') {
        const savedNames = await getDocsFromServer(names);
        const removedCategories = current.categories.filter((c) => plan.removeCategoryIds.includes(c.id));
        try {
          // A replaced list goes with all its items; items of no kept list (left by concurrent edits) are removed too.
          const keptLists = new Set(current.lists.filter((l) => !plan.removeListIds.includes(l.id)).map((l) => l.id));
          const removeItemIds = current.items.filter((i) => !keptLists.has(i.list_id)).map((i) => i.id);
          for (const [target, ids] of [[receipts, plan.removeReceiptIds], [expenses, plan.removeExpenseIds], [movements, plan.removeMovementIds], [funds, plan.removeFundIds],
            [listItems, removeItemIds], [lists, plan.removeListIds], [merchants, plan.removeMerchantIds], [templates, plan.removeTemplateIds],
            [sharedEntries, plan.removeSharedEntryIds], [sharedGroups, plan.removeSharedGroupIds], [trips, plan.removeTripIds]] as const) {
            for (let i = 0; i < ids.length; i += 200) {
              const batch = writeBatch(db);
              for (const id of ids.slice(i, i + 200)) batch.delete(doc(target, id));
              await batch.commit();
            }
          }
          // Same group size as the import (Rules: one existsAfter per category delete); each lock goes with its category.
          for (let i = 0; i < removedCategories.length; i += 8) {
            const batch = writeBatch(db);
            for (const r of removedCategories.slice(i, i + 8)) { batch.delete(doc(categories, r.id)); batch.delete(doc(names, r.name_key)); }
            await batch.commit();
          }
          // Orphan name locks (no category any more) would block names of the new categories.
          const keptKeys = new Set(current.categories.filter((c) => !plan.removeCategoryIds.includes(c.id)).map((c) => c.name_key));
          const remaining = savedNames.docs.filter((d) => !keptKeys.has(d.id) && !removedCategories.some((r) => r.name_key === d.id));
          for (let i = 0; i < remaining.length; i += 200) {
            const batch = writeBatch(db);
            for (const d of remaining.slice(i, i + 200)) batch.delete(d.ref);
            await batch.commit();
          }
        } catch {
          throw new Error('Sostituzione interrotta: riprova con lo stesso file per completarla o usa la copia di recupero per ripristinare i dati precedenti.');
        }
      }
      type Chunk = { records: readonly ExpenseRecord[]; categoryRecords: readonly Category[]; fundRecords?: readonly Fund[]; movementRecords?: readonly Movement[] };
      const chunks: Chunk[] = [];
      // At most 16 getAfter calls + cached owner lookup per category chunk (Rules limit: 20).
      for (let i = 0; i < plan.addCategories.length; i += 8) chunks.push({ records: [], categoryRecords: plan.addCategories.slice(i, i + 8) });
      // Funds before what refers to them (the Rules do not require it; the app simply shows complete data sooner).
      for (let i = 0; i < plan.addFunds.length; i += 100) chunks.push({ records: [], categoryRecords: [], fundRecords: plan.addFunds.slice(i, i + 100) });
      for (let i = 0; i < plan.addMovements.length; i += 200) chunks.push({ records: [], categoryRecords: [], movementRecords: plan.addMovements.slice(i, i + 200) });
      for (let i = 0; i < plan.addExpenses.length; i += 200) chunks.push({ records: plan.addExpenses.slice(i, i + 200), categoryRecords: [] });
      try {
        // The currency before any amount: an interrupted import never leaves amounts read in another one.
        if (plan.setCurrency) await setDoc(currencyRef, { currency: plan.setCurrency });
        // Merchants before the expenses that name them. Plain batches: the ID is the name key, so writing a merchant again
        // (the same import repeated, or the same merchant saved meanwhile) never makes a second one.
        for (let i = 0; i < plan.addMerchants.length; i += 400) {
          const batch = writeBatch(db);
          for (const m of plan.addMerchants.slice(i, i + 400)) batch.set(doc(merchants, m.id), storedMerchant(m));
          await batch.commit();
        }
        for (const { records, categoryRecords, fundRecords = [], movementRecords = [] } of chunks) {
          // Each group rechecks its IDs inside the transaction: an item saved meanwhile must be identical or the import stops.
          await runTransaction(db, async (tx) => {
            const fundDocs = await Promise.all(fundRecords.map((r) => tx.get(doc(funds, r.id))));
            const movementDocs = await Promise.all(movementRecords.map((r) => tx.get(doc(movements, r.id))));
            const expenseDocs = await Promise.all(records.map((r) => tx.get(doc(expenses, r.id))));
            const categoryDocs = await Promise.all(categoryRecords.map((r) => tx.get(doc(categories, r.id))));
            const lockDocs = await Promise.all(categoryRecords.map((r) => tx.get(doc(names, categoryNameKey(r.label)))));
            // Every read above, every write below (Firestore transactions).
            fundRecords.forEach((r, i) => {
              const existing = fundDocs[i]!;
              if (existing.exists()) {
                const parsed = parseSyncedFund(decodeFund(existing.data(), existing.id));
                if (!parsed || !sameFund(parsed, r)) throw conflict();
              } else tx.set(doc(funds, r.id), { ...storedFund(r), created_at: Timestamp.fromDate(new Date(r.created_at)), updated_at: serverTimestamp(), revision: 1 });
            });
            movementRecords.forEach((r, i) => {
              const existing = movementDocs[i]!;
              if (existing.exists()) {
                const parsed = parseSyncedMovement(decode(existing.data(), existing.id));
                if (!parsed || !sameMovement(parsed, r)) throw conflict();
              } else tx.set(doc(movements, r.id), { ...movementFields(r), created_at: Timestamp.fromDate(new Date(r.created_at)) });
            });
            records.forEach((r, i) => {
              const existing = expenseDocs[i]!;
              if (existing.exists()) {
                const parsed = parseSyncedExpense(decode(existing.data(), existing.id));
                if (!parsed || !sameExpense(parsed, r)) throw conflict();
              } else {
                const { id, created_at, ...data } = r;
                tx.set(doc(expenses, id), { ...stored(data), created_at: Timestamp.fromDate(new Date(created_at)), updated_at: serverTimestamp(), revision: 1 });
              }
            });
            categoryRecords.forEach((r, i) => {
              const existing = categoryDocs[i]!;
              const key = categoryNameKey(r.label);
              if (existing.exists()) {
                const parsed = parseSyncedCategory(decode(existing.data(), existing.id));
                if (!parsed || !sameCategory(parsed, r)) throw conflict();
              } else {
                if (lockDocs[i]!.exists() && lockDocs[i]!.data()!.category_id !== r.id) throw conflict();
                tx.set(doc(categories, r.id), { label: r.label, icon: r.icon, name_key: key, revision: 1, updated_at: serverTimestamp() });
                tx.set(doc(names, key), { category_id: r.id });
              }
            });
          });
        }
        // One transaction per list with its items (at most 501 documents: no limit of writes per transaction since March 2023); an identical saved list is skipped.
        for (const list of plan.addLists) {
          await runTransaction(db, async (tx) => {
            const ref = doc(lists, list.id);
            const existing = await tx.get(ref);
            const itemDocs = await Promise.all(list.items.map((i) => tx.get(doc(listItems, i.id))));
            if (existing.exists()) {
              const parsed = parseSyncedList(decode(existing.data(), existing.id));
              const savedItems = itemDocs.flatMap((d) => (d.exists() ? [parseSyncedListItem({ ...d.data(), id: d.id })] : []));
              if (!parsed || savedItems.some((i) => !i || i.list_id !== list.id) || !sameListRecord(listRecords([parsed], savedItems as SyncedListItem[])[0]!, list)) throw conflict();
              return;
            }
            // Products left by a deleted list with this ID are replaced; those of another list are a conflict.
            if (itemDocs.some((d) => d.exists() && d.data().list_id !== list.id)) throw conflict();
            for (const item of current.items) if (item.list_id === list.id && !list.items.some((i) => i.id === item.id)) tx.delete(doc(listItems, item.id));
            tx.set(ref, { ...storedList(list), created_at: Timestamp.fromDate(new Date(list.created_at)), updated_at: serverTimestamp() });
            list.items.forEach((i) => tx.set(doc(listItems, i.id), { list_id: list.id, name: i.name, checked: i.checked, position: i.position, ...listPriceFields(i) }));
          });
        }
        // Templates: simple documents, an identical saved one is skipped (rechecked in the transaction).
        for (let i = 0; i < plan.addTemplates.length; i += 200) {
          const group = plan.addTemplates.slice(i, i + 200);
          await runTransaction(db, async (tx) => {
            const docs = await Promise.all(group.map((r) => tx.get(doc(templates, r.id))));
            group.forEach((r, index) => {
              const existing = docs[index]!;
              if (existing.exists()) {
                const parsed = parseSyncedTemplate(decode(existing.data(), existing.id));
                if (!parsed || !sameTemplate(parsed, r)) throw conflict();
              } else tx.set(doc(templates, r.id), { ...templateFields(r), created_at: Timestamp.fromDate(new Date(r.created_at)), updated_at: serverTimestamp() });
            });
          });
        }
        // Receipts after their expenses: simple documents, an identical saved one is skipped (rechecked in the transaction).
        for (let i = 0; i < plan.addReceipts.length; i += 200) {
          const group = plan.addReceipts.slice(i, i + 200);
          await runTransaction(db, async (tx) => {
            const docs = await Promise.all(group.map((r) => tx.get(doc(receipts, r.id))));
            group.forEach((r, index) => {
              const existing = docs[index]!;
              if (existing.exists()) {
                const parsed = parseScannedReceipt(decodeReceipt(existing.data(), existing.id));
                if (!parsed || !sameScannedReceipt(parsed, r)) throw conflict();
              } else tx.set(doc(receipts, r.id), { ...storedReceipt(r), created_at: Timestamp.fromDate(new Date(r.created_at)) });
            });
          });
        }
        for (let i = 0; i < plan.addTrips.length; i += 200) {
          const group = plan.addTrips.slice(i, i + 200);
          await runTransaction(db, async (tx) => {
            const docs = await Promise.all(group.map((r) => tx.get(doc(trips, r.id))));
            group.forEach((r, index) => {
              const existing = docs[index]!;
              if (existing.exists()) {
                const parsed = parseSyncedTrip(decode(existing.data(), existing.id));
                if (!parsed || !sameTrip(parsed, r)) throw conflict();
              } else tx.set(doc(trips, r.id), { ...tripFields(r), created_at: Timestamp.fromDate(new Date(r.created_at)), updated_at: serverTimestamp(), revision: 1 });
            });
          });
        }
        // Groups of shared expenses, then their entries: an identical saved one is skipped (rechecked in the transaction).
        for (let i = 0; i < plan.addSharedGroups.length; i += 200) {
          const group = plan.addSharedGroups.slice(i, i + 200);
          await runTransaction(db, async (tx) => {
            const docs = await Promise.all(group.map((r) => tx.get(doc(sharedGroups, r.id))));
            group.forEach((r, index) => {
              const existing = docs[index]!;
              if (existing.exists()) {
                const parsed = parseSyncedSharedGroup(decodeSharedGroup(existing.data(), existing.id));
                if (!parsed || !sameSharedGroup(parsed, r)) throw conflict();
              } else tx.set(doc(sharedGroups, r.id), { ...storedSharedGroup(r), created_at: Timestamp.fromDate(new Date(r.created_at)), updated_at: serverTimestamp(), revision: 1 });
            });
          });
        }
        for (let i = 0; i < plan.addSharedEntries.length; i += 200) {
          const group = plan.addSharedEntries.slice(i, i + 200);
          await runTransaction(db, async (tx) => {
            const docs = await Promise.all(group.map((r) => tx.get(doc(sharedEntries, r.id))));
            group.forEach((r, index) => {
              const existing = docs[index]!;
              if (existing.exists()) {
                const parsed = parseSyncedSharedEntry(decodeSharedEntry(existing.data(), existing.id));
                if (!parsed || !sameSharedEntry(parsed, r)) throw conflict();
              } else tx.set(doc(sharedEntries, r.id), { ...storedSharedEntry(r), created_at: Timestamp.fromDate(new Date(r.created_at)), updated_at: serverTimestamp(), revision: 1 });
            });
          });
        }
        // General budget (one document): a merge only fills an empty one, a replace makes it equal to the file. Rechecked in the transaction.
        if (plan.setBudget) {
          const wanted = plan.setBudget;
          await runTransaction(db, async (tx) => {
            const existing = await tx.get(budgetRef);
            const saved = existing.exists() ? readBudget(existing.data()) : null;
            if (saved && sameBudgets(saved.budgets, wanted)) return;
            if (mode === 'merge' && saved && saved.budgets.length > 0) throw conflict();
            tx.set(budgetRef, { budgets: encodeBudgets(wanted), revision: (saved?.revision ?? 0) + 1, updated_at: serverTimestamp() });
          });
        }
      } catch {
        throw new Error(mode === 'replace'
          ? 'Sostituzione interrotta: riprova con lo stesso file per completarla o usa la copia di recupero per ripristinare i dati precedenti.'
          : 'Importazione interrotta: riprova con lo stesso file, nulla verrà duplicato.');
      }
    },
  };
}
