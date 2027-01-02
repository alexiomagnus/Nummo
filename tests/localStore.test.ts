import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { alignCategoriesByName, archiveAsImport, makeBackup, parseBackup } from '../src/domain/backup.ts';
import { aiChatData } from '../src/domain/aiChat.ts';
import { newDraft } from '../src/domain/expense.ts';
import { newMerchant, type Merchant } from '../src/domain/merchant.ts';
import { currencyLocked } from '../src/domain/currency.ts';
import { wordTyped } from '../src/features/backup/startOver.ts';
import { emptyFund } from '../src/domain/funds.ts';
import { civilToday } from '../src/domain/policy.ts';
import type { DataStore, SnapshotState } from '../src/services/dataStore.ts';
import { createMemoryDatabase, localMigrations, localSchemaVersion, localStoreNames, newerDatabase, pendingMigrations, type LocalDatabase } from '../src/services/localDatabase.ts';
import { createLocalStore, patchRecords, type ChangeChannel } from '../src/services/localStore.ts';

const today = civilToday();
const expense = (extra: Record<string, unknown> = {}) => ({ expense_id: randomUUID(), amount_minor: 1250, currency: 'EUR' as const, description: 'Caffè', category_id: null,
  expense_date: today, recurrence: null, price_changes: [], status_changes: [], fund_id: null, list_id: null, list_items: [], source: 'web_app' as const, schema_version: 1 as const, ...extra });
const open = (db: LocalDatabase = createMemoryDatabase()) => ({ db, store: createLocalStore(db, null) });
// Latest value of a listener, once it has answered.
function latest<T>(subscribe: (next: (value: T) => void, error: (reason: Error) => void) => () => void) {
  const state: { value?: T; error?: Error; calls: number } = { calls: 0 };
  const stop = subscribe((value) => { state.value = value; state.calls++; }, (error) => { state.error = error; });
  return { state, stop };
}
const tick = () => new Promise((resolve) => setTimeout(resolve, 5));
const restore = (store: DataStore, json: string, mode: 'merge' | 'replace') => {
  const data = parseBackup(JSON.parse(json));
  return store.importRecords(data.expenses, data.categories, mode, data.funds, data.movements, data.lists, data.budget, data.merchants, data.templates, data.receipts, undefined, data.shared, data.currency, data.trips);
};

test('schema locale: versione = numero di migrazioni, passi mancanti in ordine, versione futura rifiutata', () => {
  assert.equal(localSchemaVersion, localMigrations.length);
  assert.equal(pendingMigrations(0).length, localMigrations.length);
  assert.equal(pendingMigrations(localSchemaVersion).length, 0);
  const steps = [() => {}, () => {}, () => {}];
  assert.deepEqual(pendingMigrations(1, steps), steps.slice(1));
  assert.throws(() => pendingMigrations(steps.length + 1, steps), new RegExp(newerDatabase.slice(0, 20)));
  // Step 1 creates the original object stores, step 2 the templates, step 3 the merchants, step 4 the scanned receipts, step 5 the shared expenses, step 6 the chats, step 7 the trips; together
  // every store, keyed by `id`.
  const created: [string, unknown][] = [];
  const fake = { createObjectStore: (name: string, options: unknown) => { created.push([name, options]); } } as unknown as IDBDatabase;
  localMigrations[0]!(fake, {} as IDBTransaction);
  assert.deepEqual(created.map(([name]) => name), localStoreNames.filter((name) => name !== 'templates' && name !== 'merchants' && name !== 'receipts' && name !== 'chats' && name !== 'trips' && !name.startsWith('shared')));
  localMigrations[1]!(fake, {} as IDBTransaction);
  localMigrations[2]!(fake, {} as IDBTransaction);
  localMigrations[3]!(fake, {} as IDBTransaction);
  localMigrations[4]!(fake, {} as IDBTransaction);
  localMigrations[5]!(fake, {} as IDBTransaction);
  localMigrations[6]!(fake, {} as IDBTransaction);
  assert.deepEqual(created, localStoreNames.map((name) => [name, { keyPath: 'id' }]));
});

test('database: scritture atomiche, copie isolate, letture dentro la transazione', async () => {
  const db = createMemoryDatabase();
  await assert.rejects(db.write(async (tx) => { tx.put('expenses', { id: 'a' }); throw new Error('stop'); }), /stop/);
  assert.deepEqual(await db.read((tx) => tx.getAll('expenses')), []);
  const row = { id: 'a', nested: { n: 1 } };
  await db.write(async (tx) => { tx.put('expenses', row); assert.equal((await tx.get('expenses', 'a'))?.id, 'a'); });
  row.nested.n = 2;
  const saved = await db.read((tx) => tx.get('expenses', 'a'));
  assert.deepEqual(saved, { id: 'a', nested: { n: 1 } });
  (saved!.nested as { n: number }).n = 3;
  assert.deepEqual(await db.read((tx) => tx.get('expenses', 'a')), { id: 'a', nested: { n: 1 } });
});

test('preferenze locali: importazione una volta, modifica di un campo e ripristino esplicito', async () => {
  const { db, store } = open();
  const fund = randomUUID();
  const legacy = { expense: randomUUID(), list: '', fund };
  const observed = latest(store.watchPreferredDefaults);
  await store.savePreferredDefaults({}, legacy);
  assert.deepEqual(observed.state.value, legacy);
  const reopened = open(db).store;
  const list = randomUUID();
  assert.deepEqual(await db.read((tx) => tx.get('settings', 'preferredDefaults')), { id: 'preferredDefaults', expense: legacy.expense, list: '', fund });
  await db.write(async (tx) => { tx.put('settings', { id: 'preferredDefaults', ...legacy, listFund: randomUUID() }); });
  await reopened.savePreferredDefaults({ list }, legacy);
  assert.deepEqual(await db.read((tx) => tx.get('settings', 'preferredDefaults')), { id: 'preferredDefaults', ...legacy, list });
  const newFund = randomUUID();
  await reopened.savePreferredDefaults({ fund: newFund }, legacy);
  assert.deepEqual(await db.read((tx) => tx.get('settings', 'preferredDefaults')), { id: 'preferredDefaults', ...legacy, list, fund: newFund });
  await assert.rejects(reopened.savePreferredDefaults({ fund: 'invalid' }, legacy));
  const reset = { expense: '', list: '', fund: '' };
  await store.savePreferredDefaults(reset, legacy);
  await store.savePreferredDefaults({}, legacy);
  assert.deepEqual(observed.state.value, reset);
  observed.stop();
});

test('pagamenti eliminati in locale: salvati, conservati nelle modifiche, tolti se la serie diventa una spesa singola; nel backup', async () => {
  const { store } = open();
  // A monthly series started three months ago: three payments so far.
  const start = new Date(`${today}T00:00:00Z`); start.setUTCMonth(start.getUTCMonth() - 2);
  const request = expense({ recurrence: 'monthly', expense_date: start.toISOString().slice(0, 10) });
  await store.createExpense(request);
  const { expense_id: _id, ...data } = request;
  const saved = (await store.exportSnapshot()).expenses[0]!;
  await store.updateExpense(saved, { ...data, skipped_payments: [1] });
  const skipped = (await store.exportSnapshot()).expenses[0]!;
  assert.deepEqual(skipped.skipped_payments, [1]);
  await assert.rejects(store.updateExpense(skipped, { ...data, skipped_payments: [1, 1] }), /Spesa non valida/);
  const file = makeBackup(await store.exportSnapshot());
  assert.deepEqual(JSON.parse(file).expenses[0].skipped_payments, [1]);
  const other = open();
  await restore(other.store, file, 'merge');
  assert.deepEqual((await other.store.exportSnapshot()).expenses[0]!.skipped_payments, [1]);
  // Turned into a one-off expense: the field goes away (it would make the record invalid).
  await store.updateExpense(skipped, { ...data, recurrence: null });
  assert.equal((await store.exportSnapshot()).expenses[0]!.skipped_payments, undefined);
});

test('spese locali: creazione idempotente, listener, modifica con revisione, conflitto ed eliminazione', async () => {
  const { store } = open();
  assert.equal(store.kind, 'local');
  const seen = latest<SnapshotState<{ id: string; amount_minor: number; revision: number }>>(store.watchExpenses);
  await tick();
  assert.deepEqual(seen.state.value, { records: [], fromCache: false, pending: false, pendingIds: [] });
  const request = expense();
  const receipt = await store.createExpense(request);
  assert.equal(receipt.expense_id, request.expense_id);
  // The listener already has the expense when the save resolves.
  assert.equal(seen.state.value!.records.length, 1);
  assert.deepEqual(await store.createExpense(request), receipt, 'stessa richiesta: nessun duplicato');
  await assert.rejects(store.createExpense({ ...request, amount_minor: 1 }), /altra scheda/);
  assert.deepEqual(await store.confirmExpense(request), receipt);
  await assert.rejects(store.confirmExpense(expense()), /non risulta salvata/);
  await assert.rejects(store.createExpense(expense({ amount_minor: 0 })), /Spesa non valida/);
  await assert.rejects(store.createExpense(expense({ expense_date: '2999-01-01' })), /Spesa non valida/);

  const saved = (await store.exportSnapshot()).expenses[0]!;
  const { expense_id, ...data } = request;
  await store.updateExpense(saved, { ...data, amount_minor: 2300 });
  await assert.rejects(store.updateExpense(saved, { ...data, amount_minor: 100 }), /altra scheda/);
  const updated = (await store.exportSnapshot()).expenses[0]!;
  assert.equal(updated.revision, 2);
  assert.equal(updated.amount_minor, 2300);
  assert.equal(updated.created_at, saved.created_at);
  await assert.rejects(store.removeExpense(saved), /altra scheda/);
  await store.removeExpense(updated);
  assert.equal(seen.state.value!.records.length, 0);
  seen.stop();
  await store.createExpense(expense());
  assert.equal(seen.state.value!.records.length, 0, 'listener rimosso');
  assert.equal(typeof await store.lastChange(), 'string');
});

test('persistenza: un nuovo store sullo stesso database rilegge tutto; database diversi restano separati', async () => {
  const { db, store } = open();
  await store.createExpense(expense());
  await store.saveCategory(randomUUID(), 'Casa', 'house');
  const reopened = createLocalStore(db, null);
  const snapshot = await reopened.exportSnapshot();
  assert.equal(snapshot.expenses.length, 1);
  assert.equal(snapshot.categories[0]!.label, 'Casa');
  const other = open().store;
  assert.deepEqual((await other.exportSnapshot()).expenses, []);
  assert.equal(await other.lastChange(), null);
});

test('categorie locali: nomi unici senza distinzione di maiuscole, revisioni, rinomina ed eliminazione', async () => {
  const { store } = open();
  const id = randomUUID();
  await store.saveCategory(id, '  Spesa   casa ', 'cart');
  await assert.rejects(store.saveCategory(randomUUID(), 'spesa CASA', null), /Esiste già una categoria/);
  await assert.rejects(store.saveCategory(id, 'Altro', null), /altra scheda/, 'creazione su ID esistente');
  await assert.rejects(store.saveCategory(randomUUID(), '', null), /Inserisci il nome/);
  const saved = (await store.exportSnapshot()).categories[0]!;
  assert.equal(saved.label, 'Spesa casa');
  await store.saveCategory(id, 'Casa', 'house', saved);
  await assert.rejects(store.saveCategory(id, 'Vecchia', null, saved), /altra scheda/);
  const renamed = (await store.exportSnapshot()).categories[0]!;
  assert.deepEqual([renamed.label, renamed.icon, renamed.revision], ['Casa', 'house', 2]);
  // The old name is free again.
  await store.saveCategory(randomUUID(), 'Spesa casa', null);
  await assert.rejects(store.removeCategory(saved), /altra scheda/);
  await store.removeCategory(renamed);
  assert.deepEqual((await store.exportSnapshot()).categories.map((c) => c.label), ['Spesa casa']);
});

test('fondi, movimenti e budget locali: revisioni, data di inizio fissa, movimento idempotente, assegnazione tutto o niente', async () => {
  const { store } = open();
  const fundId = randomUUID();
  const fund = emptyFund('Vacanze', today, 0);
  await store.saveFund(fundId, fund);
  await assert.rejects(store.saveFund(fundId, fund), /altra scheda/);
  const saved = (await store.exportSnapshot()).funds[0]!;
  await assert.rejects(store.saveFund(fundId, { ...fund, start_date: '2020-01-01' }, saved), /data di inizio/);
  await store.saveFund(fundId, { ...fund, name: 'Viaggi' }, saved);
  const renamed = (await store.exportSnapshot()).funds[0]!;
  assert.deepEqual([renamed.name, renamed.revision, renamed.created_at], ['Viaggi', 2, saved.created_at]);

  const movementId = randomUUID();
  const movement = { kind: 'income' as const, amount_minor: 5000, date: today, to_fund_id: fundId, from_fund_id: null, note: 'Regalo' };
  await store.createMovement(movementId, movement);
  await store.createMovement(movementId, movement);
  await assert.rejects(store.createMovement(movementId, { ...movement, amount_minor: 1 }), /altra scheda/);
  const movements = (await store.exportSnapshot()).movements;
  assert.equal(movements.length, 1);

  const budget = latest<{ budget: { budgets: unknown[]; revision: number } | null }>(store.watchBudget);
  await tick();
  assert.equal(budget.state.value!.budget, null);
  await store.saveBudget([{ month: today.slice(0, 7), amount_minor: 80000 }], null);
  await assert.rejects(store.saveBudget([], null), /altra scheda/);
  assert.equal(budget.state.value!.budget!.revision, 1);
  assert.deepEqual((await store.exportSnapshot()).budget, [{ month: today.slice(0, 7), amount_minor: 80000 }]);

  const [a, b] = [expense(), expense()];
  await store.createExpense(a); await store.createExpense(b);
  const records = (await store.exportSnapshot()).expenses;
  const stale = records;
  const { expense_id: _, ...bData } = b;
  await store.updateExpense(stale.find((r) => r.id === b.expense_id)!, { ...bData, amount_minor: 999 });
  // One of the two records is now stale: nothing is assigned.
  await assert.rejects(store.assignFund(stale, fundId), /altra scheda/);
  assert.ok((await store.exportSnapshot()).expenses.every((r) => r.fund_id === null));
  assert.equal(await store.assignFund((await store.exportSnapshot()).expenses, fundId), 2);
  assert.ok((await store.exportSnapshot()).expenses.every((r) => r.fund_id === fundId));

  // A change keeps ID, kind and creation time; what was seen before it is stale, also for the deletion.
  const changed = { ...movement, amount_minor: 7000, note: 'Regalo di nonna' };
  await store.updateMovement(movements[0]!, changed);
  await store.updateMovement(movements[0]!, changed);
  const [updated] = (await store.exportSnapshot()).movements;
  assert.deepEqual(updated, { ...movements[0]!, ...changed });
  await assert.rejects(store.updateMovement(movements[0]!, { ...movement, amount_minor: 1 }), /altra scheda/);
  await assert.rejects(store.updateMovement(updated!, { ...changed, amount_minor: 0 }), /non valido/);
  await assert.rejects(store.updateMovement(updated!, { ...changed, kind: 'transfer', from_fund_id: randomUUID() }), /non valido/);
  await assert.rejects(store.removeMovement(movements[0]!), /altra scheda/);
  await store.removeMovement(updated!);
  await assert.rejects(store.removeMovement(updated!), /altra scheda/);
  await assert.rejects(store.updateMovement(updated!, movement), /altra scheda/);
  // A fund in use goes with its incomes, all or nothing; its expenses stay untouched and take another fund afterwards.
  await store.createMovement(movements[0]!.id, movement);
  const used = await store.exportSnapshot();
  await assert.rejects(store.removeFund(used.funds[0]!, [{ ...used.movements[0]!, amount_minor: 1 }]), /altra scheda/);
  assert.deepEqual((await store.exportSnapshot()).funds, used.funds);
  await store.removeFund(used.funds[0]!, used.movements);
  const left = await store.exportSnapshot();
  assert.deepEqual([left.funds, left.movements, left.expenses], [[], [], used.expenses]);
  const group = { name: 'Casa', self_id: randomUUID(), people: [{ id: randomUUID(), name: 'Marco' }] };
  const [groupId, sharedId, newFund] = [randomUUID(), randomUUID(), randomUUID()];
  await store.saveSharedGroup(groupId, group);
  await store.saveSharedEntry(sharedId, { group_id: groupId, kind: 'expense', amount_minor: 1000, date: today, description: 'Cena', payer_id: group.self_id,
    shares: [{ person_id: group.self_id, amount_minor: 500 }, { person_id: group.people[0]!.id, amount_minor: 500 }], category_id: null, fund_id: fundId });
  const shared = (await store.exportSnapshot()).shared.entries;
  await assert.rejects(store.assignFund(left.expenses, newFund, [{ ...shared[0]!, revision: 9 }]), /altra scheda/);
  assert.deepEqual((await store.exportSnapshot()).expenses, left.expenses);
  assert.equal(await store.assignFund(left.expenses, newFund, shared), 3);
  const moved = await store.exportSnapshot();
  assert.ok([...moved.expenses, ...moved.shared.entries].every((r) => r.fund_id === newFund));
  assert.deepEqual([moved.shared.entries[0]!.amount_minor, moved.shared.entries[0]!.revision], [1000, 2]);
});

test('prodotti locali: due schede conservano rinomina e spunta sulla stessa copia osservata', async () => {
  const { db, store } = open();
  const { store: other } = open(db);
  const listId = randomUUID();
  store.createList(listId, { name: 'Spesa', category_id: null }, [{ name: 'Pane', position: 0 }]);
  await tick();
  const [list] = (await store.exportSnapshot()).lists;
  const observed = { ...list!.items[0]!, list_id: listId };
  const current = async () => (await store.exportSnapshot()).lists[0]!.items[0]!;
  store.updateListItem(observed, { checked: true });
  await tick();
  other.updateListItem(observed, { name: ' Pane  integrale ' });
  await tick();
  assert.deepEqual(await current(), { ...list!.items[0], name: 'Pane integrale', checked: true });

  store.updateListItem(observed, { checked: false });
  await tick();
  assert.deepEqual(await current(), { ...list!.items[0], name: 'Pane integrale', checked: false });
});

test('liste locali: due schede conservano le modifiche a campi diversi della stessa lista', async () => {
  const { db, store } = open();
  const { store: other } = open(db);
  const id = randomUUID();
  store.createList(id, { name: 'Spesa', category_id: randomUUID(), fund_id: null, unchecked: 'include' });
  const [saved] = (await store.exportSnapshot()).lists;
  const observed = { ...saved!, updated_at: saved!.created_at };
  // The editor sends its whole form: only what differs from the copy it opened is written.
  const form = { name: observed.name, category_id: observed.category_id, fund_id: null, unchecked: 'include' as const };
  const category_id = randomUUID();
  const fund_id = randomUUID();
  store.updateList(observed, { ...form, category_id, fund_id });
  await store.exportSnapshot();
  other.updateList(observed, { ...form, name: ' Spesa  grande ', unchecked: 'move' });
  other.updateList(observed, { total_minor: 1250 });
  other.updateList(observed, form);
  assert.deepEqual((await other.exportSnapshot()).lists, [{ ...saved!, name: 'Spesa grande', category_id, fund_id, unchecked: 'move', total_minor: 1250 }]);
});

test('liste locali: modifiche tardive a una lista registrata o eliminata rifiutate, nessun prodotto orfano', async () => {
  const { db, store } = open();
  const { store: other } = open(db);
  const errors: unknown[] = [];
  other.onQueuedWriteError((reason) => errors.push(reason));
  const id = randomUUID();
  store.createList(id, { name: 'Spesa', category_id: null }, [{ name: 'Pane', position: 0 }]);
  const [saved] = (await store.exportSnapshot()).lists;
  const observed = { ...saved!, updated_at: saved!.created_at };
  const bread = { ...saved!.items[0]!, list_id: id };
  const lateEdits = () => {
    other.updateList(observed, { total_minor: 999 });
    other.addListItem(id, 'Uova', 2);
    other.updateListItem(bread, { checked: true });
    other.removeListItem(bread);
  };
  const { expense_id: _, ...data } = expense({ description: 'Spesa', list_id: id, list_items: ['Pane'], amount_minor: 325 });
  await store.registerList(observed, randomUUID(), data, bread.id);
  const registered = (await store.exportSnapshot()).lists;
  lateEdits();
  assert.deepEqual((await other.exportSnapshot()).lists, registered);
  assert.equal(errors.length, 4);
  for (const reason of errors) assert.match(String(reason), /registrata o eliminata/);

  // The page that deletes has not seen the last product yet: it goes with its list all the same.
  const second = randomUUID();
  store.createList(second, { name: 'Altra', category_id: null }, [{ name: 'Sale', position: 0 }]);
  const stale = (await store.exportSnapshot()).lists.find((list) => list.id === second)!;
  other.addListItem(second, 'Olio', 1);
  await other.exportSnapshot();
  store.removeList({ ...stale, updated_at: stale.created_at }, stale.items.map((item) => ({ ...item, list_id: second })));
  store.removeList(observed, []);
  await store.exportSnapshot();
  errors.length = 0;
  lateEdits();
  await other.exportSnapshot();
  assert.equal(errors.length, 4);
  assert.deepEqual(await db.read((tx) => tx.getAll('listItems')), []);
  assert.deepEqual(await db.read((tx) => tx.getAll('lists')), []);
});

test('liste locali automatiche: il totale è verificato prima di archiviare e i prezzi sono ripristinabili', async () => {
  const { store } = open();
  const id = randomUUID();
  store.createList(id, { name: 'Acquisti', category_id: null, total_mode: 'automatic' },
    [{ name: 'Pane', position: 0, price_minor: 125 }]);
  store.addListItem(id, 'Latte', 1, 200);
  const observed = (await store.exportSnapshot()).lists[0]!;
  const list = { ...observed, updated_at: observed.created_at };
  const milk = { ...observed.items[1]!, list_id: id };
  const expenseId = randomUUID();
  const { expense_id: _, ...data } = expense({ description: 'Acquisti', list_id: id, list_items: ['Pane', 'Latte'], amount_minor: 325 });
  store.updateListItem(milk, { price_minor: 220 });
  await assert.rejects(store.registerList(list, expenseId, data, milk.id), /prezzi o i prodotti/);
  const current = { ...data, amount_minor: 345 };
  await store.registerList(list, expenseId, current, milk.id);
  await store.registerList(list, expenseId, current, milk.id);
  const archive = await store.exportSnapshot();
  assert.equal(archive.expenses.length, 1);
  const copy = open();
  await restore(copy.store, makeBackup(archive), 'merge');
  const saved = (await copy.store.exportSnapshot()).lists[0]!;
  assert.equal(saved.total_mode, 'automatic');
  assert.equal(saved.total_minor, 345);
  assert.deepEqual(saved.items.map((item) => item.price_minor), [125, 220]);
});

test('liste locali: modifiche in ordine, registrazione unica, eliminazione della spesa che riattiva la lista', async () => {
  const { store } = open();
  const errors: unknown[] = [];
  store.onQueuedWriteError((reason) => errors.push(reason));
  const lists = latest<SnapshotState<{ id: string; expense_id: string | null; name: string; total_minor: number | null }>>(store.watchLists);
  const items = latest<SnapshotState<{ id: string; list_id: string; name: string; checked: boolean; position: number }>>(store.watchListItems);
  const listId = randomUUID();
  store.createList(listId, { name: ' Sabato ', category_id: null, unchecked: 'move' }, [{ name: 'Latte', position: 0 }]);
  store.addListItem(listId, 'Pane', 1);
  assert.throws(() => store.addListItem(listId, '', 2), /Prodotto non valido/);
  assert.throws(() => store.createList(randomUUID(), { name: '', category_id: null }), /Lista non valida/);
  assert.throws(() => store.createList(randomUUID(), { name: 'X', category_id: null, unchecked: 'all' as never }), /Lista non valida/);
  await tick();
  assert.equal(lists.state.value!.records[0]!.name, 'Sabato');
  assert.equal((lists.state.value!.records[0] as { unchecked?: string }).unchecked, 'move');
  assert.deepEqual(items.state.value!.records.map((i) => i.name).sort(), ['Latte', 'Pane']);
  const bread = items.state.value!.records.find((i) => i.name === 'Pane')!;
  // Two quick edits of the same product keep their order.
  store.updateListItem(bread, { checked: true });
  store.updateListItem({ ...bread, checked: true }, { name: 'Pane integrale' });
  const fundId = randomUUID();
  store.updateList(lists.state.value!.records[0] as never, { total_minor: 730, fund_id: fundId });
  await tick();
  assert.deepEqual(items.state.value!.records.find((i) => i.id === bread.id), { ...bread, checked: true, name: 'Pane integrale' });
  assert.equal(lists.state.value!.records[0]!.total_minor, 730);

  const list = lists.state.value!.records[0] as never;
  const expenseId = randomUUID();
  const { expense_id: _, ...data } = expense({ amount_minor: 730, description: 'Sabato', fund_id: fundId, list_id: listId, list_items: ['Pane integrale'] });
  await assert.rejects(store.registerList(list, expenseId, { ...data, list_id: randomUUID() }, bread.id), /Spesa non valida/);
  await assert.rejects(store.registerList(list, expenseId, data, randomUUID()), /lista è vuota/);
  await store.registerList(list, expenseId, data, bread.id);
  await store.registerList(list, expenseId, data, bread.id);
  await assert.rejects(store.registerList(list, randomUUID(), data, bread.id), /già stata registrata/);
  let snapshot = await store.exportSnapshot();
  assert.equal(snapshot.expenses.length, 1);
  assert.deepEqual(snapshot.expenses[0]!.list_items, ['Pane integrale']);
  assert.equal(snapshot.lists[0]!.expense_id, expenseId);
  assert.equal(snapshot.lists[0]!.items.length, 2);
  assert.equal(snapshot.lists[0]!.fund_id, fundId);
  assert.equal(snapshot.expenses[0]!.fund_id, fundId);
  assert.throws(() => store.updateList(lists.state.value!.records[0] as never, { name: 'Altro' }), /Lista non valida/, 'lista archiviata');

  await store.removeExpense(snapshot.expenses[0]!);
  snapshot = await store.exportSnapshot();
  assert.equal(snapshot.lists[0]!.expense_id, expenseId);
  store.removeList(lists.state.value!.records[0] as never, items.state.value!.records as never);
  await tick();
  assert.deepEqual([lists.state.value!.records.length, items.state.value!.records.length], [0, 0]);
  assert.deepEqual(errors, []);
});

test('backup locale: esportazione e ripristino completo su un dispositivo vuoto, identici e ripetibili', async () => {
  const { store } = open();
  const categoryId = randomUUID(), fundId = randomUUID(), listId = randomUUID();
  await store.saveCategory(categoryId, 'Alimentari', 'cart');
  await store.saveFund(fundId, emptyFund('Casa', today, 1));
  await store.createMovement(randomUUID(), { kind: 'income', amount_minor: 100, date: today, to_fund_id: fundId, from_fund_id: null, note: '' });
  await store.saveBudget([{ month: today.slice(0, 7), amount_minor: 50000 }], null);
  await store.createExpense(expense({ category_id: categoryId, fund_id: fundId }));
  await store.createExpense(expense({ description: 'Musica', recurrence: 'monthly', expense_date: '2026-01-15' }));
  store.createList(listId, { name: 'Lista', category_id: categoryId, fund_id: fundId }, [{ name: 'Uova', position: 0 }]);
  await tick();
  const fixed = new Date('2026-11-12T10:00:00.000Z');
  const json = makeBackup(await store.exportSnapshot(), fixed);
  assert.equal(parseBackup(JSON.parse(json)).lists[0]!.fund_id, fundId);

  const fresh = open().store;
  const preview = await fresh.previewImport(parseBackup(JSON.parse(json)));
  assert.deepEqual([preview.merge.addExpenses.length, preview.merge.addCategories.length, preview.merge.addFunds.length, preview.merge.addLists.length, preview.merge.conflicts.length], [2, 1, 1, 1, 0]);
  assert.deepEqual((await fresh.exportSnapshot()).expenses, [], 'l’anteprima non scrive');
  await restore(fresh, json, 'replace');
  assert.equal(makeBackup(await fresh.exportSnapshot(), fixed), json, 'stesso backup dopo il ripristino');
  // Repeating either mode changes nothing: identical items are skipped, never rewritten.
  const before = await fresh.exportSnapshot();
  await restore(fresh, json, 'merge');
  await restore(fresh, json, 'replace');
  assert.deepEqual(await fresh.exportSnapshot(), before);
});

test('ripristino locale: unione su un altro dispositivo con le stesse categorie predefinite, ripetibile', async () => {
  const { store } = open();
  const [oldFood, newFood, own] = [randomUUID(), randomUUID(), randomUUID()];
  await store.saveCategory(oldFood, 'Alimentari', 'cart');
  await store.saveCategory(own, 'Viaggi', null);
  await store.createExpense(expense({ description: 'Pane', category_id: oldFood }));
  await store.createExpense(expense({ description: 'Treno', category_id: own }));
  const json = makeBackup(await store.exportSnapshot());
  const other = open().store;
  await other.saveCategory(newFood, 'Alimentari', 'coffee');
  await other.createExpense(expense({ description: 'Già qui', category_id: newFood }));
  await restore(other, json, 'merge');
  const after = await other.exportSnapshot();
  assert.deepEqual(after.categories.map((c) => [c.id, c.label, c.icon]).sort(), [[newFood, 'Alimentari', 'coffee'], [own, 'Viaggi', null]].sort());
  assert.deepEqual(Object.fromEntries(after.expenses.map((e) => [e.description, e.category_id])), { Pane: newFood, Treno: own, 'Già qui': newFood });
  await restore(other, json, 'merge');
  assert.deepEqual(await other.exportSnapshot(), after, 'una seconda unione non cambia nulla');
});

test('ripristino locale: unione bloccata dai conflitti senza modifiche, sostituzione che rende l’archivio uguale al file', async () => {
  const { store } = open();
  const categoryId = randomUUID();
  await store.saveCategory(categoryId, 'Alimentari', 'cart');
  const kept = expense({ category_id: categoryId });
  await store.createExpense(kept);
  const json = makeBackup(await store.exportSnapshot());

  // The device changes after the backup: one expense edited, one added, a category added, a list created.
  const saved = (await store.exportSnapshot()).expenses[0]!;
  const { expense_id: _, ...data } = kept;
  await store.updateExpense(saved, { ...data, amount_minor: 9999 });
  await store.createExpense(expense({ description: 'Nuova' }));
  await store.saveCategory(randomUUID(), 'Extra', null);
  store.createList(randomUUID(), { name: 'Lista', category_id: null }, [{ name: 'Sale', position: 0 }]);
  await tick();
  const changed = await store.exportSnapshot();

  await assert.rejects(restore(store, json, 'merge'), /Importazione bloccata: 1 elementi diversi/);
  assert.deepEqual(await store.exportSnapshot(), changed, 'unione bloccata: nessuna modifica');

  const preview = await store.previewImport(parseBackup(JSON.parse(json)));
  assert.deepEqual([preview.replace.removeExpenseIds.length, preview.replace.removeCategoryIds.length, preview.replace.removeListIds.length, preview.replace.addExpenses.length], [2, 1, 1, 1]);
  await restore(store, json, 'replace');
  const restored = await store.exportSnapshot();
  assert.deepEqual(restored.expenses.map((e) => [e.id, e.amount_minor]), [[kept.expense_id, 1250]]);
  assert.deepEqual(restored.categories.map((c) => c.label), ['Alimentari']);
  assert.deepEqual(restored.lists, []);
  // Invalid files are refused before anything is read or written.
  await assert.rejects(store.importRecords([{ ...restored.expenses[0]!, amount_minor: -1 }], []), /non valide/);
  assert.deepEqual(await store.exportSnapshot(), restored);
});

test('ripristino locale atomico: un errore di scrittura a metà lascia l’archivio com’era', async () => {
  const { db, store } = open();
  await store.createExpense(expense());
  await store.saveCategory(randomUUID(), 'Vecchia', null);
  const before = await store.exportSnapshot();
  const source = open().store;
  await source.saveCategory(randomUUID(), 'Nuova', null);
  for (let i = 0; i < 3; i++) await source.createExpense(expense({ description: `Spesa ${i}` }));
  const json = makeBackup(await source.exportSnapshot());
  // The device fails (e.g. no space left) after deletions and some additions have been made in the transaction.
  let puts = 0;
  const failing: LocalDatabase = { ...db, write: (work) => db.write((tx) => work({ ...tx, put: (name, row) => { if (name === 'expenses' && ++puts === 2) throw new Error('QuotaExceededError'); tx.put(name, row); } })) };
  await assert.rejects(restore(createLocalStore(failing, null), json, 'replace'), /QuotaExceededError/);
  assert.deepEqual(await store.exportSnapshot(), before);
  await restore(store, json, 'replace');
  assert.deepEqual((await store.exportSnapshot()).categories.map((c) => c.label), ['Nuova']);
});

test('archivio locale corrotto: righe non valide bloccano lettura ed esportazione invece di sparire', async () => {
  const { db, store } = open();
  await store.createExpense(expense());
  await db.write(async (tx) => { tx.put('expenses', { id: randomUUID(), amount_minor: 'molto' }); });
  const seen = latest(store.watchExpenses);
  await tick();
  assert.match(seen.state.error?.message ?? '', /Archivio non valido/);
  assert.equal(seen.state.value, undefined);
  await assert.rejects(store.exportSnapshot(), /Archivio non valido/);
  await assert.rejects(store.importRecords([], []), /Archivio non valido/);
});

test('più schede: una modifica avvisa le altre, che rileggono dal database condiviso', async () => {
  const db = createMemoryDatabase();
  const channels: ChangeChannel[] = [];
  const channel = (): ChangeChannel => {
    const self: ChangeChannel = { onmessage: null, close: () => {}, postMessage: (message) => { for (const other of channels) if (other !== self) other.onmessage?.({ data: message }); } };
    channels.push(self);
    return self;
  };
  const first = createLocalStore(db, channel());
  const second = createLocalStore(db, channel());
  const seen = latest<SnapshotState<{ id: string }>>(second.watchExpenses);
  let changes = 0;
  second.onChange(() => { changes++; });
  await tick();
  await first.createExpense(expense());
  await tick();
  assert.equal(seen.state.value!.records.length, 1);
  assert.equal(changes, 1);
  // The second tab edits on the revision it saw; the first tab's stale copy is then refused.
  const record = (await second.exportSnapshot()).expenses[0]!;
  const { id: _id, created_at: _c, revision: _r, updated_at: _u, ...data } = record;
  await second.updateExpense(record, { ...data, amount_minor: 1 });
  await assert.rejects(first.removeExpense(record), /altra scheda/);
});

test('salvataggio locale: gli osservatori ricevono solo le righe cambiate, uguali a una rilettura completa', async () => {
  const memory = createMemoryDatabase();
  let reads = 0;
  const db: LocalDatabase = { ...memory, read: (work) => { reads++; return memory.read(work); } };
  const channel: ChangeChannel = { postMessage: () => {}, onmessage: null, close: () => {} };
  const store = createLocalStore(db, channel);
  const seen = latest(store.watchExpenses);
  const merchants = latest(store.watchMerchants);
  await tick();
  const requests = Array.from({ length: 6 }, (_, i) => expense({ description: `Spesa ${i}` }));
  const start = reads;
  for (const request of requests) await store.createExpense(request);
  const records = () => seen.state.value!.records;
  const { expense_id: _, ...data } = requests[2]!;
  const untouched = records().find((r) => r.id === requests[0]!.expense_id);
  await store.updateExpense(records().find((r) => r.id === requests[2]!.expense_id)!, { ...data, amount_minor: 77 });
  await store.removeExpense(records().find((r) => r.id === requests[4]!.expense_id)!);
  assert.equal(reads, start, 'nessuna rilettura');
  assert.equal(merchants.state.calls, 1, 'un archivio non toccato non viene annunciato');
  assert.equal(records().find((r) => r.id === requests[0]!.expense_id), untouched);
  const byId = <T extends { id: string }>(rows: readonly T[]) => [...rows].sort((a, b) => (a.id < b.id ? -1 : 1));
  const fresh = latest(createLocalStore(memory, null).watchExpenses);
  await tick();
  assert.deepEqual(byId(records()), byId(fresh.state.value!.records));
  assert.equal(records().length, 5);

  // Another tab writes and announces it while this one saves: the read under way began before this save, so all is read again.
  await memory.write(async (tx) => { tx.put('expenses', { ...(await tx.get('expenses', requests[1]!.expense_id))!, description: 'Altra scheda', revision: 2 }); });
  channel.onmessage!({ data: ['expenses'] });
  const late = expense({ description: 'Durante la lettura' });
  await store.createExpense(late);
  await tick();
  assert.deepEqual(records().map((r) => r.description).filter((d) => d === 'Altra scheda' || d === 'Durante la lettura').sort(), ['Altra scheda', 'Durante la lettura']);
});

test('righe cambiate: ordine per chiave, sostituzione, eliminazione, riga non valida', () => {
  const parse = (value: unknown) => { const row = value as { id: string; bad?: boolean }; return row.bad ? null : row; };
  const saved = [{ id: 'b' }, { id: 'd' }, { id: 'f' }];
  assert.deepEqual(patchRecords(saved, new Map<string, { id: string } | null>([['g', { id: 'g' }], ['a', { id: 'a' }], ['e', { id: 'e' }], ['d', null], ['z', null]]), parse)!.map((r) => r.id), ['a', 'b', 'e', 'f', 'g']);
  const replaced = { id: 'd', name: 'nuovo' };
  assert.equal(patchRecords(saved, new Map([['d', replaced]]), parse)![1], replaced);
  assert.equal(patchRecords(saved, new Map([['d', { id: 'd', bad: true }]]), parse), null);
  assert.deepEqual(saved.map((r) => r.id), ['b', 'd', 'f']);
});

test('salvataggio locale: riuscito solo se la scrittura è confermata; un listener in errore non lo trasforma in fallimento', async () => {
  const { db, store } = open();
  // Scrittura rifiutata dal database (es. spazio esaurito): errore, nessun dato, nessun cambio registrato.
  const failing: LocalDatabase = { ...db, write: () => Promise.reject(new Error('Salvataggio sul dispositivo non riuscito: lo spazio potrebbe essere esaurito. Nessuna modifica.')) };
  const broken = createLocalStore(failing, null);
  await assert.rejects(broken.createExpense(expense()), /Salvataggio sul dispositivo non riuscito/);
  assert.equal((await store.exportSnapshot()).expenses.length, 0);
  assert.equal(await store.lastChange(), null);
  // Scrittura confermata: un listener che lancia non cambia l’esito né i dati salvati.
  store.onChange(() => { throw new Error('listener'); });
  await store.createExpense(expense());
  assert.equal((await store.exportSnapshot()).expenses.length, 1);
  assert.equal(typeof await store.lastChange(), 'string');
});

test('template locali: creazione, modifica che conserva la data di creazione, eliminazione, dati non validi rifiutati subito', async () => {
  const { store } = open();
  const templates = latest<SnapshotState<{ id: string; description: string; amount_minor: number | null; merchant: string | null; created_at: string; updated_at: string }>>(store.watchTemplates);
  const errors: unknown[] = [];
  store.onQueuedWriteError((reason) => errors.push(reason));
  const category_id = randomUUID();
  const data = { description: 'Caffè al bar', amount_minor: null, date: '2026-11-01', category_id, fund_id: null, merchant: null };
  const id = randomUUID();
  store.saveTemplate(id, data);
  assert.throws(() => store.saveTemplate(randomUUID(), { ...data, description: '' }), /Template non valido/);
  assert.throws(() => store.saveTemplate(randomUUID(), { ...data, amount_minor: 0 }), /Template non valido/);
  assert.throws(() => store.saveTemplate(randomUUID(), { ...data, date: '2026-02-30' }), /Template non valido/);
  assert.throws(() => store.saveTemplate(randomUUID(), { ...data, category_id: 'x' }), /Template non valido/);
  assert.throws(() => store.saveTemplate(randomUUID(), { ...data, merchant: ' Bar ' }), /Template non valido/);
  assert.throws(() => store.saveTemplate(randomUUID(), { ...data, merchant: 'x'.repeat(61) }), /Template non valido/);
  await tick();
  assert.equal(templates.state.value!.records.length, 1);
  const saved = templates.state.value!.records[0]!;
  assert.deepEqual([saved.amount_minor, saved.merchant], [null, null]);
  store.saveTemplate(id, { ...data, description: 'Colazione', amount_minor: 180, merchant: 'Bar Roma' }, saved as never);
  await tick();
  const edited = templates.state.value!.records[0]!;
  assert.deepEqual([edited.description, edited.amount_minor, edited.merchant, edited.created_at], ['Colazione', 180, 'Bar Roma', saved.created_at]);
  store.removeTemplate(edited as never);
  await tick();
  assert.deepEqual(templates.state.value!.records, []);
  assert.deepEqual(errors, []);
});

test('template salvati prima della rimozione (senza esercente) tornano leggibili e modificabili', async () => {
  const { db, store } = open();
  const id = randomUUID();
  // A row of the `templates` store as written on 15 November (no merchant field).
  await db.write(async (tx) => { tx.put('templates', { id, description: 'Spesa settimanale', amount_minor: 4500, date: '2026-11-01',
    category_id: randomUUID(), fund_id: null, created_at: '2026-11-15T08:00:00.000Z', updated_at: '2026-11-15T08:00:00.000Z' }); });
  const templates = latest(store.watchTemplates);
  await tick();
  const old = templates.state.value!.records[0]!;
  assert.deepEqual([old.description, old.merchant], ['Spesa settimanale', null]);
  store.saveTemplate(id, { ...old, merchant: 'Conad' }, old);
  await tick();
  assert.deepEqual([templates.state.value!.records[0]!.merchant, templates.state.value!.records[0]!.created_at], ['Conad', '2026-11-15T08:00:00.000Z']);
});

test('template locali: due schede uniscono i campi modificati e una modifica tardiva non ricrea un template eliminato', async () => {
  const { db, store } = open();
  const { store: other } = open(db);
  const id = randomUUID();
  const date = '2026-11-01';
  const timestamp = '2026-11-15T08:00:00.000Z';
  await db.write(async (tx) => {
    tx.put('templates', { id, description: 'Spesa', amount_minor: 4500, date, category_id: randomUUID(),
      fund_id: null, created_at: timestamp, updated_at: timestamp });
  });
  const [initial] = (await store.exportSnapshot()).templates;
  const [observedByOther] = (await other.exportSnapshot()).templates;
  assert.ok(initial && observedByOther);

  store.saveTemplate(id, { ...initial, merchant: 'Conad', fund_id: randomUUID() }, initial);
  const [firstEdit] = (await store.exportSnapshot()).templates;
  assert.ok(firstEdit);
  other.saveTemplate(id, { ...observedByOther, description: 'Spesa settimanale', amount_minor: 5000 }, observedByOther);
  const [merged] = (await other.exportSnapshot()).templates;
  assert.ok(merged);
  assert.deepEqual(merged, { ...firstEdit, description: 'Spesa settimanale', amount_minor: 5000, updated_at: merged.updated_at });
  other.saveTemplate(id, observedByOther, observedByOther);
  assert.deepEqual((await other.exportSnapshot()).templates, [merged]);

  store.saveTemplate(id, { ...firstEdit, merchant: null, fund_id: null }, firstEdit);
  const [cleared] = (await store.exportSnapshot()).templates;
  assert.ok(cleared);
  assert.deepEqual(cleared, { ...merged, merchant: null, fund_id: null, updated_at: cleared.updated_at });

  store.removeTemplate(cleared);
  assert.deepEqual((await store.exportSnapshot()).templates, []);
  const errors: unknown[] = [];
  other.onQueuedWriteError((reason) => errors.push(reason));
  other.saveTemplate(id, { ...merged, amount_minor: 6000 }, merged);
  assert.deepEqual((await other.exportSnapshot()).templates, []);
  assert.match(String(errors[0]), /altra scheda/);
});

test('template nel backup: v11 completo e ripetibile, unione con conflitto, sostituzione; v7 letto di nuovo, v8–v10 senza template', async () => {
  const first = open();
  const templateId = randomUUID();
  first.store.saveTemplate(templateId, { description: 'Spesa settimanale', amount_minor: 4500, date: '2026-11-01', category_id: randomUUID(), fund_id: null, merchant: 'Conad' });
  first.store.saveTemplate(randomUUID(), { description: 'Caffè', amount_minor: null, date: '2026-11-01', category_id: randomUUID(), fund_id: null, merchant: null });
  await tick();
  const json = makeBackup(await first.store.exportSnapshot());
  const file = JSON.parse(json);
  assert.equal(file.version, 16);
  assert.equal(file.templates.length, 2);
  // Sorted by description; the merchant only when there is one.
  assert.deepEqual(Object.keys(file.templates[0]).sort(), ['amount_minor', 'category_id', 'created_at', 'date', 'description', 'fund_id', 'id']);
  assert.equal(file.templates[1].merchant, 'Conad');
  const second = open();
  await restore(second.store, json, 'merge');
  assert.equal(makeBackup(await second.store.exportSnapshot(), new Date(file.exported_at)), json, 'identico dopo il ripristino');
  await restore(second.store, json, 'merge'); // repeatable: identical items are skipped
  // The same ID with other content blocks a merge; a replace makes the archive equal to the file.
  second.store.saveTemplate(templateId, { description: 'Altro', amount_minor: 1, date: '2026-11-01', category_id: randomUUID(), fund_id: null, merchant: null });
  await tick();
  await assert.rejects(restore(second.store, json, 'merge'), /Importazione bloccata/);
  const preview = await second.store.previewImport(parseBackup(file));
  assert.deepEqual(preview.merge.conflicts.map((c) => [c.kind, c.label]), [['template', 'Spesa settimanale']]);
  await restore(second.store, json, 'replace');
  assert.equal(makeBackup(await second.store.exportSnapshot(), new Date(file.exported_at)), json);
  // v7 (15 November): its templates are read again, without merchant; a merchant there is refused.
  const plain = file.templates.find((x: { merchant?: string }) => !x.merchant);
  const v7 = { ...file, version: 7, templates: [plain] };
  assert.deepEqual(parseBackup(v7).templates?.map((x) => [x.id, x.merchant]), [[plain.id, null]]);
  assert.throws(() => parseBackup({ ...file, version: 7 }), /versione 11/);
  // v8–v10 were written without templates: a `templates` field there is ignored; older than v7 likewise.
  for (const version of [6, 8, 9, 10]) assert.equal(parseBackup({ ...v7, version }).templates, undefined, String(version));
});

test('esercenti locali: creati con la prima spesa, un solo esercente per Amazon/amazon/AMAZON, modifica e rimozione', async () => {
  const { store } = open();
  const merchants = latest(store.watchMerchants);
  const expenses = latest(store.watchExpenses);
  await tick();
  // Without merchant: exactly as before.
  const plain = expense();
  await store.createExpense(plain);
  // First use: the merchant is created in the same write.
  const first = expense({ merchant_id: 'm-amazon' });
  await store.createExpense(first, { id: 'm-amazon', name: 'Amazon' });
  // Same merchant typed again in other capitals: the app resolves it to the saved one and sends no new merchant; even a
  // stale form that sends it again (merchant not loaded yet) never makes a second one nor renames it.
  await store.createExpense(expense({ merchant_id: 'm-amazon' }));
  await store.createExpense(expense({ merchant_id: 'm-amazon' }), { id: 'm-amazon', name: 'AMAZON' });
  await tick();
  assert.deepEqual(merchants.state.value!.records, [{ id: 'm-amazon', name: 'Amazon' }]);
  assert.equal(expenses.state.value!.records.filter((e) => e.merchant_id === 'm-amazon').length, 3);
  assert.equal(expenses.state.value!.records.find((e) => e.id === plain.expense_id)!.merchant_id, undefined);
  // A merchant ID that names nothing (and no merchant to create) is refused, with nothing written.
  await assert.rejects(store.createExpense(expense({ merchant_id: 'm-nessuno' })), /non esiste più/);
  await assert.rejects(store.createExpense(expense({ merchant_id: 'm-coop' }), { id: 'm-esselunga', name: 'Esselunga' }), /Esercente non valido/);
  await assert.rejects(store.createExpense(expense({ merchant_id: 'm-coop' }), { id: 'm-coop', name: 'Esselunga' }), /Esercente non valido/);
  await tick();
  assert.equal(expenses.state.value!.records.length, 4);
  // Edit: change to a new merchant, then remove it; the merchant stays for the suggestions.
  const saved = () => expenses.state.value!.records.find((e) => e.id === first.expense_id)!;
  const { expense_id: _id, ...data } = first;
  await store.updateExpense(saved(), { ...data, merchant_id: 'm-coop' }, { id: 'm-coop', name: 'Coop' });
  await tick();
  assert.equal(saved().merchant_id, 'm-coop');
  const { merchant_id: _m, ...withoutMerchant } = data as typeof data & { merchant_id?: string };
  await store.updateExpense(saved(), withoutMerchant);
  await tick();
  assert.equal('merchant_id' in saved(), false);
  assert.deepEqual(merchants.state.value!.records.map((m) => m.id).sort(), ['m-amazon', 'm-coop']);
  // Back to an existing merchant without sending it again.
  await store.updateExpense(saved(), { ...data, merchant_id: 'm-amazon' });
  await tick();
  assert.equal(saved().merchant_id, 'm-amazon');
  merchants.stop(); expenses.stop();
});

test('esercenti locali: backup e ripristino; archivi diversi restano separati', async () => {
  const { store } = open();
  await store.createExpense(expense({ merchant_id: 'm-ebay' }), { id: 'm-ebay', name: 'eBay' });
  const json = makeBackup(await store.exportSnapshot());
  assert.deepEqual(JSON.parse(json).merchants, [{ id: 'm-ebay', name: 'eBay' }]);
  // Another archive (another browser profile or device) does not see them until a backup is imported explicitly.
  const other = open();
  assert.deepEqual((await other.store.exportSnapshot()).merchants, []);
  await restore(other.store, json, 'merge');
  const copy = await other.store.exportSnapshot();
  assert.deepEqual(copy.merchants, [{ id: 'm-ebay', name: 'eBay' }]);
  assert.equal(copy.expenses[0]!.merchant_id, 'm-ebay');
  // Repeating it changes nothing; a replace with a file without merchants removes them with the expenses.
  await restore(other.store, json, 'merge');
  assert.equal((await other.store.exportSnapshot()).expenses.length, 1);
  await restore(other.store, makeBackup({ expenses: [], categories: [] }), 'replace');
  const empty = await other.store.exportSnapshot();
  assert.deepEqual([empty.expenses.length, empty.merchants.length], [0, 0]);
  // The first archive is untouched.
  assert.equal((await store.exportSnapshot()).merchants.length, 1);
});

test('esercenti locali: un record corrotto blocca lettura ed esportazione', async () => {
  const { db, store } = open();
  await db.write(async (tx) => { tx.put('merchants', { id: 'm-amazon', name: 'Ebay' }); });
  const merchants = latest(store.watchMerchants);
  await tick();
  assert.ok(merchants.state.error);
  await assert.rejects(store.exportSnapshot(), /Archivio non valido/);
  merchants.stop();
});

test('passaggio tra modalità: le predefinite di entrambi gli archivi si allineano per nome, si aggiunge solo ciò che manca', async () => {
  const { store: from } = open();
  const { store: to } = open();
  // Both archives seeded their own "Alimentari" (different IDs); the source also has a category of its own.
  const [fromFood, toFood, travel] = [randomUUID(), randomUUID(), randomUUID()];
  await from.saveCategory(fromFood, 'Alimentari', 'cart');
  await from.saveCategory(travel, 'Viaggi', null);
  await to.saveCategory(toFood, 'Alimentari', 'cart');
  const kept = expense({ description: 'Già nel destinatario', category_id: null });
  await from.createExpense(expense({ description: 'Pane', category_id: fromFood }));
  await from.createExpense(expense({ description: 'Treno', category_id: travel }));
  await from.createExpense(kept);
  // The same record in both archives, created_at included: two createExpense calls would each take their own time, and
  // a millisecond between them made the expense a conflict instead of an identical one (flaky until 21 November).
  const keptRecord = (await from.exportSnapshot()).expenses.filter((e) => e.id === kept.expense_id);
  await to.importRecords(keptRecord, [], 'merge');
  const move = async () => {
    const { data } = alignCategoriesByName(archiveAsImport(await from.exportSnapshot()), (await to.exportSnapshot()).categories);
    const plan = (await to.previewImport(data)).merge;
    return { data, plan };
  };
  const { data, plan } = await move();
  assert.deepEqual(plan.conflicts, []);
  assert.equal(plan.addExpenses.length, 2);
  assert.equal(plan.sameExpenses, 1);
  assert.deepEqual(plan.addCategories.map((c) => c.label), ['Viaggi']);
  await to.importRecords(data.expenses, data.categories, 'merge', data.funds, data.movements, data.lists, data.budget, data.merchants, data.templates, data.receipts, undefined, data.shared);
  const after = await to.exportSnapshot();
  assert.deepEqual(after.categories.map((c) => c.label).sort(), ['Alimentari', 'Viaggi']);
  assert.equal(after.expenses.find((e) => e.description === 'Pane')!.category_id, toFood);
  assert.equal(after.expenses.length, 3);
  // Repeating the move adds nothing; the source is never changed.
  const again = await move();
  assert.equal(again.plan.addExpenses.length + again.plan.addCategories.length, 0);
  assert.equal((await from.exportSnapshot()).categories.find((c) => c.label === 'Alimentari')!.id, fromFood);
});

test('elimina tutte le spese in locale: solo le spese, in una transazione; il resto resta', async () => {
  const { store } = open();
  const categoryId = randomUUID();
  await store.saveCategory(categoryId, 'Casa', 'house');
  await store.createExpense(expense({ category_id: categoryId }));
  await store.createExpense(expense({ recurrence: 'monthly' }));
  const expenses = latest(store.watchExpenses);
  await tick();
  assert.equal(expenses.state.value?.records.length, 2);
  assert.equal(await store.removeAllExpenses(), 2);
  await tick();
  assert.equal(expenses.state.value?.records.length, 0, 'i listener vedono l’archivio senza spese');
  const snapshot = await store.exportSnapshot();
  assert.equal(snapshot.expenses.length, 0);
  assert.deepEqual(snapshot.categories.map((c) => c.id), [categoryId]);
  assert.equal(await store.removeAllExpenses(), 0, 'ripetibile');
  expenses.stop();
});

test('esercenti: creazione dalla pagina, nome già presente rifiutato senza riscriverlo', async () => {
  const { store } = open();
  await store.createMerchant('  bar   sport ');
  await store.createMerchant('eBay');
  await assert.rejects(store.createMerchant('BAR SPORT'), /Esiste già un esercente/);
  await assert.rejects(store.createMerchant('   '), /Scrivi il nome/);
  await assert.rejects(store.createMerchant('x'.repeat(61)), /al massimo 60/);
  const saved = await store.exportSnapshot();
  assert.deepEqual([...saved.merchants].sort((a, b) => a.id.localeCompare(b.id)), [{ id: 'm-bar sport', name: 'Bar Sport' }, { id: 'm-ebay', name: 'eBay' }]);
  assert.ok(makeBackup(saved));
  assert.equal(await store.removeMerchant({ id: 'm-ebay', name: 'eBay' }), 0);
});

test('esercenti: rinomina, unione con un esercente esistente ed eliminazione che lo toglie dalle spese', async () => {
  const { store } = open();
  const typo = { id: 'm-eselunga', name: 'Eselunga' }, right = { id: 'm-esselunga', name: 'Esselunga' };
  const a = expense({ merchant_id: typo.id }), b = expense({ merchant_id: typo.id }), c = expense({ merchant_id: right.id }), d = expense();
  await store.createExpense(a, typo);
  await store.createExpense(b);
  await store.createExpense(c, right);
  await store.createExpense(d);
  const snapshot = async () => store.exportSnapshot();
  const byId = async (id: string) => (await snapshot()).expenses.find((e) => e.id === id)!;
  // Same key: only the displayed name.
  assert.equal(await store.renameMerchant(typo, '  eselunga  '), 0);
  assert.deepEqual((await snapshot()).merchants.find((m) => m.id === typo.id), { id: typo.id, name: 'eselunga' });
  await assert.rejects(store.renameMerchant(typo, '   '), /Scrivi il nome/);
  await assert.rejects(store.renameMerchant(typo, 'x'.repeat(61)), /al massimo 60/);
  // Another key that already exists: the two become one, with the typed name; revisions advance.
  const before = await byId(a.expense_id);
  assert.equal(await store.renameMerchant(typo, 'ESSELUNGA'), 2);
  let saved = await snapshot();
  assert.deepEqual(saved.merchants, [{ id: right.id, name: 'ESSELUNGA' }]);
  assert.deepEqual(saved.expenses.filter((e) => e.merchant_id === right.id).length, 3);
  assert.equal((await byId(a.expense_id)).revision, before.revision + 1);
  assert.equal((await byId(d.expense_id)).merchant_id ?? null, null, 'una spesa senza esercente non cambia');
  await assert.rejects(store.renameMerchant(typo, 'Altro'), /sono cambiati/, 'esercente già unito');
  // Another key that does not exist: created, the old one removed.
  assert.equal(await store.renameMerchant({ id: right.id, name: 'ESSELUNGA' }, 'Esselunga Bari'), 3);
  saved = await snapshot();
  assert.deepEqual(saved.merchants, [{ id: 'm-esselunga bari', name: 'Esselunga Bari' }]);
  // Removal: taken off every expense, which stays.
  assert.equal(await store.removeMerchant({ id: 'm-esselunga bari', name: 'Esselunga Bari' }), 3);
  saved = await snapshot();
  assert.deepEqual(saved.merchants, []);
  assert.equal(saved.expenses.length, 4);
  assert.ok(saved.expenses.every((e) => (e.merchant_id ?? null) === null));
  assert.ok(makeBackup(saved), 'archivio ancora esportabile');
});

test('scontrini in locale: salvati solo con la spesa, eliminati con lei o da soli, tutti con "Elimina tutte le spese"; backup v12', async () => {
  const { store } = open();
  const receipts = latest(store.watchReceipts);
  const scanned = { merchant: 'Conad', total_minor: 2475, date: today, items: ['Latte', 'Pane'], discount_minor: 120, provider: 'gemini' as const };
  const merchant = newMerchant('Conad') as Merchant;
  const first = { ...expense({ description: 'Spesa' }), category_id: randomUUID(), merchant_id: merchant.id };
  const entry = { id: first.expense_id, request: first, merchant, receipt: scanned };
  await store.createQuickBatch([entry]);
  await store.createQuickBatch([entry]);
  assert.deepEqual((await store.exportSnapshot()).merchants, [merchant]);
  await store.createExpense(expense({ description: 'Senza scontrino' }));
  await tick();
  assert.deepEqual(receipts.state.value!.records.map((r) => [r.id, r.merchant, r.items, r.provider]), [[first.expense_id, 'Conad', ['Latte', 'Pane'], 'gemini']]);
  // Same ID and creation time as the expense; a receipt is not valid on its own.
  const snapshot = await store.exportSnapshot();
  assert.equal(snapshot.receipts[0]!.created_at, snapshot.expenses.find((e) => e.id === first.expense_id)!.created_at);
  const wrong = { ...expense(), category_id: randomUUID() };
  await assert.rejects(store.createQuickBatch([{ id: wrong.expense_id, request: wrong, receipt: { ...scanned, items: ['a\nb'] } }]), /Scontrino non valido/);
  await assert.rejects(store.createQuickBatch([{ id: wrong.expense_id, request: wrong, merchant }]), /Esercente non valido/);
  assert.equal((await store.exportSnapshot()).expenses.length, 2, 'nessuna spesa senza il suo scontrino valido');
  // Backup v12: round trip byte for byte, then the receipt alone, then with its expense.
  const json = makeBackup(await store.exportSnapshot());
  const file = JSON.parse(json);
  assert.equal(file.version, 16);
  assert.deepEqual(Object.keys(file.receipts[0]).sort(), ['created_at', 'date', 'discount_minor', 'id', 'items', 'merchant', 'provider', 'total_minor']);
  const other = open();
  await restore(other.store, json, 'merge');
  assert.equal(makeBackup(await other.store.exportSnapshot(), new Date(file.exported_at)), json);
  await restore(other.store, json, 'merge');
  store.removeReceipt(snapshot.receipts[0]!);
  await tick();
  assert.deepEqual(receipts.state.value!.records, []);
  assert.equal((await store.exportSnapshot()).expenses.length, 2, 'la spesa resta');
  // Deleting the expense takes its receipt; "Elimina tutte le spese" takes all of them.
  const saved = (await other.store.exportSnapshot()).expenses.find((e) => e.id === first.expense_id)!;
  await other.store.removeExpense(saved);
  assert.deepEqual((await other.store.exportSnapshot()).receipts, []);
  await restore(other.store, json, 'merge');
  assert.equal((await other.store.exportSnapshot()).receipts.length, 1);
  assert.equal(await other.store.removeAllExpenses(), 2);
  assert.deepEqual((await other.store.exportSnapshot()).receipts, []);
  // A replace makes the receipts equal to the file.
  await restore(other.store, json, 'replace');
  assert.equal(makeBackup(await other.store.exportSnapshot(), new Date(file.exported_at)), json);
  receipts.stop();
});

test('inserimento rapido: operazione mista atomica e idempotente', async () => {
  const { store } = open();
  const group_id = randomUUID(), self_id = randomUUID(), person = randomUUID(), category_id = randomUUID();
  await store.saveSharedGroup(group_id, { name: 'Rapido', self_id, people: [{ id: person, name: 'Alex' }] });
  const request = { ...expense(), category_id, recurrence: 'monthly' as const };
  const shared = { kind: 'expense' as const, category_id, group_id, description: 'Cena', date: civilToday(), amount_minor: 504,
    fund_id: null, payer_id: self_id, shares: [self_id, person].map(person_id => ({ person_id, amount_minor: 252 })) };
  const entry = { id: randomUUID(), shared };
  const first = { id: request.expense_id, request };
  await assert.rejects(store.createQuickBatch([first, { ...entry, shared: { ...shared, amount_minor: 0 } }]));
  assert.ok(!(await store.exportSnapshot()).expenses.some(x => x.id === first.id));
  const other = { ...expense(), category_id };
  const batch = [first, entry, { id: other.expense_id, request: other }];
  await store.createQuickBatch(batch);
  await store.createQuickBatch(batch);
  await assert.rejects(store.createQuickBatch([entry, { ...first, request: { ...request, amount_minor: 999 } }]));
  const snapshot = await store.exportSnapshot();
  assert.equal(snapshot.expenses.find(x => x.id === first.id)?.recurrence, 'monthly');
  assert.equal(snapshot.expenses.find(x => x.id === other.expense_id)?.recurrence, null);
  assert.equal(snapshot.shared.entries.filter(x => x.id === entry.id).length, 1);
  await store.removeSharedGroup(snapshot.shared.groups.find(x => x.id === group_id)!);
  await store.removeExpense(snapshot.expenses.find(x => x.id === first.id)!);
  await store.removeExpense(snapshot.expenses.find(x => x.id === other.expense_id)!);
});

test('chat: bozza salvata e ripresa, registrata con le spese in una transazione, mai riscritta né registrata due volte', async () => {
  const { store } = open();
  const chats = latest(store.watchChats);
  const failures: unknown[] = [];
  store.onQueuedWriteError((reason) => failures.push(reason));
  const id = randomUUID(), category_id = randomUUID();
  const request = { ...expense(), category_id };
  const row = { ...newDraft(), id: request.expense_id, kind: 'expense' as const, amount: '12.50', description: 'Caffè', date: today, categoryId: category_id, groupId: '', payerId: '', foreign: '' };
  store.saveChat(id, aiChatData(['caffè 12,50'], [row], false), false);
  await tick();
  const draft = chats.state.value!.records[0]!;
  assert.deepEqual([draft.id, draft.registered, draft.messages, draft.rows], [id, false, ['caffè 12,50'], [row]]);
  const batch = [{ id: request.expense_id, request }];
  const chat = { id, data: aiChatData(['caffè 12,50'], [row], true) };
  // Refused entries leave the draft as it was.
  await assert.rejects(store.createQuickBatch([{ id: request.expense_id, request: { ...request, amount_minor: 0 } }], chat));
  await tick();
  assert.equal(chats.state.value!.records[0]!.registered, false);
  await store.createQuickBatch(batch, chat);
  await store.createQuickBatch(batch, chat);
  const registered = chats.state.value!.records[0]!;
  assert.deepEqual([registered.registered, registered.created_at], [true, draft.created_at]);
  assert.equal((await store.exportSnapshot()).expenses.length, 1);
  store.saveChat(id, aiChatData(['altro'], [row], false), true);
  await tick();
  assert.match(String(failures[0]), /già registrate/);
  assert.equal(chats.state.value!.records[0]!.registered, true);
  // Expenses deleted since: the old chat does not bring them back.
  await store.removeExpense((await store.exportSnapshot()).expenses[0]!);
  await assert.rejects(store.createQuickBatch(batch, chat), /già registrate/);
  assert.equal((await store.exportSnapshot()).expenses.length, 0);
  assert.ok(!makeBackup(await store.exportSnapshot()).includes('caffè 12,50'), 'fuori dai backup');
  store.removeChats([id]);
  await tick();
  assert.deepEqual(chats.state.value!.records, []);
  chats.stop();
});

test('valuta in locale: scelta solo senza importi, nei backup, unione con un’altra valuta rifiutata senza scritture', async () => {
  const { store } = open();
  const watched = latest(store.watchCurrency);
  await tick();
  assert.deepEqual(watched.state.value, { saved: null, confirmed: true });
  await store.saveCurrency('CHF');
  await tick();
  assert.deepEqual(watched.state.value, { saved: 'CHF', confirmed: true });
  await store.createExpense(expense({ currency: 'CHF' }));
  await assert.rejects(store.saveCurrency('EUR'), new RegExp(currencyLocked.slice(0, 30)));
  await store.saveCurrency('CHF');
  const json = makeBackup(await store.exportSnapshot());
  assert.equal(JSON.parse(json).currency, 'CHF');

  // An archive without amounts takes the currency of the file; one with euros refuses it and stays as it was.
  const empty = open().store;
  await restore(empty, json, 'merge');
  assert.equal((await empty.exportSnapshot()).currency, 'CHF');
  const euros = open().store;
  await euros.createExpense(expense());
  await assert.rejects(restore(euros, json, 'merge'));
  const kept = await euros.exportSnapshot();
  assert.deepEqual([kept.currency, kept.expenses.length], ['EUR', 1]);
  await restore(euros, json, 'replace');
  const replaced = await euros.exportSnapshot();
  assert.deepEqual([replaced.currency, replaced.expenses.map((e) => e.currency)], ['CHF', ['CHF']]);
  // Categories alone belong to no currency.
  await empty.importRecords([], []);
  assert.equal((await empty.exportSnapshot()).currency, 'CHF');
  watched.stop();
});

test('nuova valuta in locale: si riparte da zero in una transazione, restano le categorie', async () => {
  const { db, store } = open();
  const channel: ChangeChannel & { sent: unknown[] } = { sent: [], postMessage(value) { this.sent.push(value); }, onmessage: null, close() {} };
  const here = createLocalStore(db, channel);
  const [categoryId, fundId] = [randomUUID(), randomUUID()];
  await store.saveCategory(categoryId, 'Casa', null);
  await store.saveFund(fundId, emptyFund('Vacanze', today, 0));
  await store.savePreferredDefaults({ expense: categoryId, fund: fundId }, { expense: '', list: '', fund: '' });
  await store.createExpense(expense({ category_id: categoryId }));
  await store.saveTrip(randomUUID(), { name: 'Londra', currency: 'GBP', start_date: today, end_date: null, rate: '1.2', archived: true });
  const before = await store.exportSnapshot();

  await assert.rejects(here.startOver('KWD'));
  assert.deepEqual(await store.exportSnapshot(), before);
  await here.startOver('JPY');
  assert.deepEqual(channel.sent, ['erased']);
  const after = await store.exportSnapshot();
  assert.deepEqual([after.currency, after.categories], ['JPY', before.categories]);
  assert.deepEqual([after.expenses, after.funds, after.trips, after.merchants], [[], [], [], []]);
  const preferred = latest(store.watchPreferredDefaults);
  await tick();
  assert.deepEqual([preferred.state.value?.expense, preferred.state.value?.fund], [categoryId, '']);
  preferred.stop();

  // The backup asked for first brings everything back, in the old currency.
  await restore(store, makeBackup(before), 'replace');
  const back = await store.exportSnapshot();
  assert.deepEqual([back.currency, back.expenses.length, back.funds.length, back.trips.length], ['EUR', 1, 1, 1]);
});

test('conferma: solo "Nummo", scritto così', () => {
  assert.deepEqual(['Nummo', ' Nummo ', 'NUMMO', 'nummo', ''].map(wordTyped), [true, true, false, false, false]);
});
