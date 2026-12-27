// Integrity of the data, quick tier (docs/test-integrita.md): defects found on 27 December 2026, sequences of random operations on two
// tabs, money figures against an independent oracle, damaged files, dates and time zones. Every random case names its seed.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { archiveAsImport, createdAhead, exportCsv, makeBackup, parseBackup, planImport, validateBackupData, type ImportData } from '../src/domain/backup.ts';
import type { ExpenseRecord } from '../src/domain/contract.ts';
import { csvToImport } from '../src/domain/csvImport.ts';
import { currencyChanged } from '../src/domain/currency.ts';
import { dataOf, type ExpenseData } from '../src/domain/expense.ts';
import type { SyncedExpense } from '../src/domain/firestore.ts';
import { balanceAt, budgetState, emptyFund, monthOverview } from '../src/domain/funds.ts';
import { breakdown, expandOccurrences } from '../src/domain/history.ts';
import { merchantOfId, newMerchant, parseMerchant, resolveMerchant } from '../src/domain/merchant.ts';
import { civilToday, latestCivilDate, listPolicy } from '../src/domain/policy.ts';
import { createMemoryDatabase, type LocalDatabase } from '../src/services/localDatabase.ts';
import { createLocalStore } from '../src/services/localStore.ts';
import { addDays, expectedBalance, expectedPayments, meaning, random, syntheticArchive, type Payment } from './integrity/support.ts';

const today = civilToday();
const uuid = () => crypto.randomUUID();
const expense = (extra: Partial<ExpenseData> = {}) => ({ expense_id: uuid(), amount_minor: 1250, currency: 'EUR' as const, description: 'Caffè', category_id: null, expense_date: today, recurrence: null,
  price_changes: [], status_changes: [], fund_id: null, list_id: null, list_items: [], source: 'web_app' as const, schema_version: 1 as const, ...extra });
// Two tabs of the same browser: two stores on one database.
const tabs = (db: LocalDatabase = createMemoryDatabase()) => ({ db, first: createLocalStore(db, null), second: createLocalStore(db, null) });
type Store = ReturnType<typeof createLocalStore>;
const restore = (store: Store, d: ImportData, mode: 'merge' | 'replace') => store.importRecords(d.expenses, d.categories, mode, d.funds, d.movements, d.lists, d.budget, d.merchants, d.templates, d.receipts, undefined, d.shared, d.currency, d.trips);
// What every archive must satisfy, whatever was done to it: its backup can be read, and holds the same data.
async function assertRestorable(store: Store, note = '') {
  const saved = await store.exportSnapshot();
  const data = parseBackup(JSON.parse(makeBackup(saved)));
  assert.deepEqual(meaning(data), meaning(saved), note);
  return data;
}
const inZone = async (zone: string, work: () => unknown) => {
  const before = process.env.TZ;
  process.env.TZ = zone;
  try { await work(); } finally { if (before === undefined) delete process.env.TZ; else process.env.TZ = before; }
};

// ---- Defects found, one test each ----

test('integrità: togliere una spesa da un viaggio e l’importo in valuta li toglie davvero (Standard)', async () => {
  const { first } = tabs();
  const trip = uuid();
  await first.saveTrip(trip, { name: 'Londra', currency: 'GBP', start_date: '2026-12-01', end_date: null, rate: '1.2', archived: false });
  await first.createExpense(expense({ trip_id: trip, original: { currency: 'GBP', amount_minor: 1000, rate: '1.25' } }));
  const saved = (await first.exportSnapshot()).expenses[0]! as SyncedExpense;
  const { trip_id: _trip, original: _original, ...data } = dataOf(saved);
  await first.updateExpense(saved, data);
  const after = (await first.exportSnapshot()).expenses[0]!;
  assert.deepEqual([after.trip_id, after.original], [undefined, undefined]);
  assert.deepEqual(dataOf(after), data);
});

test('integrità: valuta cambiata in un’altra scheda, nessuna scrittura nella valuta precedente', async () => {
  const { first, second } = tabs();
  await first.saveCurrency('USD');
  const category = uuid(), list = uuid();
  await assert.rejects(second.createExpense(expense()), new RegExp(currencyChanged));
  const row = expense({ category_id: category });
  await assert.rejects(second.createQuickBatch([{ id: row.expense_id, request: row }]), new RegExp(currencyChanged));
  second.createList(list, { name: 'Spesa', category_id: null }, [{ name: 'Pane', position: 0 }]);
  const saved = (await second.exportSnapshot()).lists[0]!;
  await assert.rejects(second.registerList({ ...saved, updated_at: saved.created_at }, uuid(), dataOf(expense({ list_id: list, list_items: ['Pane'] })), saved.items[0]!.id), new RegExp(currencyChanged));
  assert.equal((await first.exportSnapshot()).expenses.length, 0);
  await first.createExpense(expense({ currency: 'USD' }));
  await assertRestorable(first);
});

test('integrità: due fondi con lo stesso nome, rifiutati in Standard e leggibili da un backup', async () => {
  const { first, second } = tabs();
  await first.saveFund(uuid(), emptyFund('Casa', today, 0));
  await assert.rejects(second.saveFund(uuid(), emptyFund('casa', today, 1)), /Esiste già un fondo/);
  await second.saveFund(uuid(), emptyFund('Auto', today, 1));
  const auto = (await second.exportSnapshot()).funds.find((f) => f.name === 'Auto')! as Parameters<Store['removeFund']>[0];
  await assert.rejects(first.saveFund(auto.id, emptyFund('CASA', today, 1), auto), /Esiste già un fondo/);
  // Two devices in Avanzata can still do it: their backup must be readable, with both funds.
  const twins = ['1', '2'].map((n) => ({ ...emptyFund('Casa', today, 0), id: `00000000-0000-4000-8000-00000000000${n}`, created_at: '2026-01-01T00:00:00.000Z' }));
  const file = archiveAsImport({ expenses: [], categories: [], funds: twins });
  assert.equal(file.funds.length, 2);
  const target = tabs().first;
  await restore(target, file, 'replace');
  await restore(target, file, 'merge');
  const [one, two] = (await target.exportSnapshot()).funds as Parameters<Store['removeFund']>[0][];
  await target.saveFund(one!.id, { ...emptyFund('Casa', today, 0), archived: true }, one);
  await assert.rejects(target.saveFund(uuid(), emptyFund('Casa', today, 0)), /Esiste già un fondo/);
  await target.saveFund(two!.id, emptyFund('Casa al mare', today, 0), two);
  assert.deepEqual(Object.fromEntries((await target.exportSnapshot()).funds.map((f) => [f.name, f.archived])), { Casa: true, 'Casa al mare': false });
  await assert.throws(() => validateBackupData([], [], [twins[0], twins[0]]), /Fondi nel backup/, 'lo stesso ID resta un duplicato');
});

test('integrità: un backup fatto più a est, o con l’orologio avanti, si ripristina', async () => {
  const { first } = tabs();
  const east = latestCivilDate();
  await inZone('Pacific/Kiritimati', async () => {
    assert.equal(civilToday(), east);
    await first.createExpense(expense({ expense_date: east }));
    await first.createExpense(expense({ expense_date: '2026-01-31', recurrence: 'monthly', status_changes: [{ date: east, status: 'cancelled' }] }));
    first.saveTemplate(uuid(), { description: 'T', amount_minor: null, date: east, category_id: uuid(), fund_id: null, merchant: null });
    await first.exportSnapshot();
  });
  await inZone('Pacific/Pago_Pago', async () => {
    assert.ok(civilToday() < east);
    const target = tabs().first;
    await restore(target, await assertRestorable(first), 'replace');
    assert.equal((await target.exportSnapshot()).expenses.length, 2);
  });
  const ahead = { ...syntheticArchive(1, 3, today), receipts: [] };
  const late = { ...ahead, expenses: ahead.expenses.map((e) => ({ ...e, created_at: '2031-01-01T00:00:00.000Z' })) };
  assert.deepEqual(meaning(archiveAsImport(late)), meaning(late));
  assert.deepEqual([createdAhead(ahead), createdAhead(late)], [false, true], 'Avanzata lo rifiuta prima di scrivere: le Rules non lo accettano');
  assert.throws(() => archiveAsImport({ expenses: [{ ...late.expenses[0]!, recurrence: null, expense_date: addDays(east, 1), price_changes: [], status_changes: [] }], categories: [] }), 'il giorno dopo resta un errore');
});

test('integrità: un nome che cambia lettere con la maiuscola non crea un esercente illeggibile', async () => {
  for (const name of ['ßtore', 'ﬁat', 'ŉ bar', 'ǰazz', 'İstanbul', 'ςigma', 'ΑΣ', 'amazon', 'BURGER KING', 'a/b 100%', "l'angolo"]) {
    const created = newMerchant(name);
    assert.ok(typeof created !== 'string' && parseMerchant(created), name);
    const typed = resolveMerchant(name, []);
    assert.ok(parseMerchant(typed.create), name);
    assert.equal(merchantOfId(typed.merchant_id!).id, typed.merchant_id);
    assert.ok(parseMerchant(merchantOfId(typed.merchant_id!)), name);
  }
  const { first } = tabs();
  await first.createMerchant('ßtore');
  await assertRestorable(first);
  assert.equal(csvToImport('Data;Descrizione;Importo;Esercente\n2026-11-01;Caffè;1,25;ßtore', { categories: [], funds: [], merchants: [] }, today).data.merchants?.[0]?.name, 'ßtore');
});

test('integrità: spesa che nomina un esercente eliminato altrove, il backup resta leggibile e completo', () => {
  const record: ExpenseRecord = { ...dataOf(expense({ merchant_id: 'm-burger king' })), id: uuid(), created_at: '2026-01-01T00:00:00.000Z' };
  const data = archiveAsImport({ expenses: [record], categories: [], merchants: [] });
  assert.deepEqual(data.merchants, [{ id: 'm-burger king', name: 'Burger King' }]);
  assert.equal(data.expenses[0]!.merchant_id, 'm-burger king');
  const again = planImport(data, { expenses: [record], categories: [], merchants: [] }, 'merge');
  assert.deepEqual([again.conflicts, again.addExpenses, again.addMerchants.length], [[], [], 1]);
});

test('integrità: lista riempita da due schede, il 501° prodotto è rifiutato con un errore visibile', async () => {
  const { first, second } = tabs();
  const id = uuid();
  const errors: string[] = [];
  second.onQueuedWriteError((reason) => errors.push((reason as Error).message));
  first.createList(id, { name: 'Grande', category_id: null }, Array.from({ length: listPolicy.maxItems - 1 }, (_, i) => ({ name: `P${i}`, position: i })));
  await first.exportSnapshot();
  second.addListItem(id, 'Ultimo', 499);
  second.addListItem(id, 'Di troppo', 500);
  assert.equal((await second.exportSnapshot()).lists[0]!.items.length, listPolicy.maxItems);
  assert.deepEqual(errors, ['Una lista può contenere al massimo 500 prodotti.']);
  await assertRestorable(second);
});

test('integrità: una modifica che renderebbe illeggibile la spesa è rifiutata', async () => {
  const { first } = tabs();
  await first.createExpense(expense({ expense_date: '2026-01-01', recurrence: 'monthly', schema_version: 3, calendar_changes: [{ index: 20, start: '2028-01-01', recurrence: 'yearly' }] }));
  const saved = (await first.exportSnapshot()).expenses[0]! as SyncedExpense;
  const { calendar_changes: _, ...data } = dataOf(saved);
  await assert.rejects(first.updateExpense(saved, { ...data, schema_version: 1 }), /Spesa non valida/);
  assert.deepEqual((await first.exportSnapshot()).expenses[0], saved);
});

// ---- Random operations on two tabs, against a plain model ----

for (const seed of [11, 22, 33, 44, 55, 66]) {
  test(`integrità: 250 operazioni casuali su due schede, nulla si perde o si duplica (seme ${seed})`, async () => {
    const r = random(seed);
    const { db, first, second } = tabs();
    const model = new Map<string, ExpenseData>();
    const funds = new Set<string>();
    // Copies a tab may still show after the other changed them: writing on one must fail and change nothing.
    const stale: SyncedExpense[] = [];
    // The device refuses a write now and then, half-way through the transaction.
    let fail = false;
    const flaky = createLocalStore({ ...db, write: (work) => db.write(async (tx) => { const value = await work(tx); if (fail) throw new Error('disco pieno'); return value; }) }, null);
    const random_ = () => ({ ...expense({ amount_minor: r.int(1, 1_000_000), description: `Spesa ${r.int(0, 999)}`, expense_date: addDays(today, -r.int(0, 900)),
      fund_id: funds.size && r.chance(0.5) ? r.pick([...funds]) : null, ...(r.chance(0.2) ? { recurrence: r.pick(['weekly', 'monthly', 'yearly'] as const) } : {}) }), expense_id: r.uuid() });
    for (let step = 0; step < 250; step++) {
      const store = r.pick([first, second]);
      const saved = (await store.exportSnapshot()).expenses as SyncedExpense[];
      const action = r.int(0, 8);
      if (action <= 2 || saved.length === 0) {
        const request = random_();
        const { expense_id, ...data } = request;
        // Double press: the same request twice at once.
        const answers = await Promise.all([store.createExpense(request), second.createExpense(request)]);
        assert.equal(answers[0].created_at, answers[1].created_at);
        model.set(expense_id, data);
      } else if (action === 3 || action === 4) {
        const target = r.pick(saved);
        const { expense_id: _, ...data } = random_();
        await store.updateExpense(target, data);
        model.set(target.id, data);
        stale.push(target);
      } else if (action === 5) {
        const target = r.pick(saved);
        await store.removeExpense(target);
        model.delete(target.id);
        stale.push(target);
      } else if (action === 6 && stale.length) {
        const old = r.pick(stale);
        await assert.rejects(store.updateExpense(old, dataOf(old)), /cambiati|altra scheda/);
        await assert.rejects(store.removeExpense(old), /cambiati|altra scheda/);
      } else if (action === 7) {
        fail = true;
        await assert.rejects(flaky.createExpense(random_()), /disco pieno/);
        await assert.rejects(flaky.removeAllExpenses(), /disco pieno/);
        fail = false;
      } else if (action === 8 && funds.size < 6) {
        const id = r.uuid();
        await store.saveFund(id, emptyFund(`Fondo ${funds.size}`, '2023-01-01', 0));
        funds.add(id);
      }
    }
    const snapshot = await first.exportSnapshot();
    assert.deepEqual(Object.fromEntries(snapshot.expenses.map((e) => [e.id, dataOf(e)])), Object.fromEntries([...model].map(([id, data]) => [id, dataOf(data)])));
    assert.equal(snapshot.funds.length, funds.size);
    // A restore on an empty device gives the same archive; a second import of the same file changes nothing.
    const data = await assertRestorable(second);
    const target = tabs().first;
    await restore(target, data, 'replace');
    const once = await target.exportSnapshot();
    await restore(target, data, 'merge');
    assert.deepEqual(await target.exportSnapshot(), once);
    assert.deepEqual(meaning(once), meaning(snapshot));
  });
}

// ---- Money figures against the oracle ----

for (const seed of [1, 2, 3, 4, 5]) for (const day of ['2024-02-29', '2025-12-31', '2026-03-31', today]) {
  test(`integrità: spese, saldi, Analisi e Fondi uguali all’oracolo (seme ${seed}, ${day})`, () => {
    const data = syntheticArchive(seed, 150, day);
    const payments = new Map(data.expenses.map((e) => [e.id, expectedPayments(e, day)]));
    const expected = [...payments.values()].flat();
    const text = (p: { id: string; date: string; amount: bigint | number }) => `${p.id} ${p.date} ${p.amount}`;
    const actual = expandOccurrences(data.expenses, day);
    assert.deepEqual(actual.map((o) => text({ id: o.expenseId, date: o.date, amount: o.amount_minor })).sort(), expected.map(text).sort());
    const sources = { funds: data.funds, movements: data.movements, expenses: data.expenses };
    for (const fund of data.funds) assert.equal(BigInt(balanceAt(sources, fund.id, day, day)), expectedBalance(fund, data.movements, payments, data.expenses, day), fund.name);
    const sum = (items: readonly Payment[]) => items.reduce((total, p) => total + p.amount, 0n);
    const inMonth = expected.filter((p) => p.date.startsWith(day.slice(0, 7)));
    // The same month in three places: Analisi, the overview of Fondi, and the plain list.
    assert.equal(BigInt(breakdown(actual, data.categories, 'month', day).total), sum(inMonth));
    const overview = monthOverview(sources, day.slice(0, 7), day);
    assert.equal(BigInt(overview.spent), sum(inMonth));
    assert.equal(BigInt(overview.available), data.funds.reduce((total, f) => total + expectedBalance(f, data.movements, payments, data.expenses, day), 0n));
    // Rebuilt from its backup, the archive gives the same figures.
    const back = archiveAsImport(data);
    assert.deepEqual(monthOverview({ funds: [...back.funds].sort((a, b) => a.name < b.name ? -1 : 1), movements: back.movements, expenses: back.expenses }, day.slice(0, 7), day).available, overview.available);
  });
}

test('integrità: soglie di budget esatte al centesimo', () => {
  for (let k = 1; k < 200_000; k += 7) {
    assert.equal(budgetState(4 * k, 5 * k), 'near');
    assert.equal(budgetState(4 * k - 1, 5 * k), 'ok');
    assert.equal(budgetState(5 * k, 5 * k), 'reached');
    assert.equal(budgetState(5 * k + 1, 5 * k), 'over');
  }
});

test('integrità: importi impossibili mai accettati, in scrittura e in lettura', async () => {
  const { first } = tabs();
  const base = syntheticArchive(9, 1, today);
  for (const amount_minor of [0, -0, -1, 0.5, 1e21, Number.NaN, Infinity, -Infinity, Number.MAX_SAFE_INTEGER + 1, 100_000_000_000, null, '100', undefined, true]) {
    await assert.rejects(first.createExpense(expense({ amount_minor: amount_minor as number })));
    assert.throws(() => validateBackupData([{ ...base.expenses[0], amount_minor }], []), String(amount_minor));
    assert.throws(() => validateBackupData([], [], base.funds, [{ ...base.movements[0], amount_minor }]), String(amount_minor));
  }
  assert.equal((await first.exportSnapshot()).expenses.length, 0);
});

// ---- Backup and CSV ----

for (const seed of [101, 102, 103]) {
  test(`integrità: andata e ritorno del backup e ripetizione, equivalenza semantica (seme ${seed})`, async () => {
    const data = syntheticArchive(seed, 400, today);
    const { first } = tabs();
    await restore(first, archiveAsImport(data), 'replace');
    const saved = await first.exportSnapshot();
    assert.deepEqual(meaning(saved), meaning(data));
    const at = new Date('2026-12-27T10:00:00Z');
    const json = makeBackup(saved, at);
    assert.equal(makeBackup(parseBackup(JSON.parse(json)), at), json, 'il secondo giro dà lo stesso file');
    // Merge into an archive with its own data: all of both, nothing overwritten.
    const own = syntheticArchive(seed + 1000, 50, today);
    const other = tabs().first;
    await restore(other, { ...own, categories: [], budget: [], funds: [], movements: [], merchants: [], expenses: own.expenses.map(({ merchant_id: _, ...e }) => ({ ...e, category_id: null, fund_id: null })), lists: [], templates: [] }, 'replace');
    const before = (await other.exportSnapshot()).expenses;
    await restore(other, parseBackup(JSON.parse(json)), 'merge');
    const merged = (await other.exportSnapshot()).expenses;
    assert.equal(merged.length, before.length + data.expenses.length);
    for (const e of before) assert.deepEqual(merged.find((m) => m.id === e.id), e);
  });

  test(`integrità: file danneggiati, o rifiutati per intero o letti senza cambiare i dati (seme ${seed})`, async () => {
    const r = random(seed);
    const { first } = tabs();
    await restore(first, archiveAsImport(syntheticArchive(seed, 10, today)), 'replace');
    const before = await first.exportSnapshot();
    const json = makeBackup(syntheticArchive(seed + 1, 25, today));
    // Truncated anywhere: never valid JSON.
    for (let i = 0; i < 40; i++) assert.throws(() => parseBackup(JSON.parse(json.slice(0, r.int(0, json.length - 2)))));
    const junk = [null, '', -1, 1.5, 'x', [], {}, '2026-02-30', '9999-12-31', true, 1e300, { id: 1 }];
    const known = ['expenses', 'categories', 'funds', 'movements', 'lists', 'merchants', 'templates', 'receipts', 'trips'] as const;
    let refused = 0;
    for (let i = 0; i < 400; i++) {
      const file = JSON.parse(json) as Record<string, any>;
      const kind = r.pick(known), row = r.pick(file[kind] as Record<string, unknown>[]);
      const key = r.pick(Object.keys(row));
      const value = r.pick(junk);
      if (r.chance(0.3)) delete row[key]; else row[key] = value;
      let data: ImportData;
      try { data = parseBackup(file); } catch (reason) { refused++; assert.ok(reason instanceof Error && !(reason instanceof TypeError), `${kind}.${key} = ${JSON.stringify(value)}: ${String(reason)}`); continue; }
      // Accepted (an optional field, a name): then nothing is dropped, and it can be written and read again.
      assert.equal(data.expenses.length, file.expenses.length);
      assert.deepEqual(meaning(archiveAsImport(data)), meaning(data), `${kind}.${key} = ${JSON.stringify(value)}`);
    }
    assert.ok(refused > 250, `rifiutati ${refused}`);
    assert.deepEqual(await first.exportSnapshot(), before);
  });
}

test('integrità: il CSV riporta ogni pagamento con data e importo esatti', () => {
  const data = syntheticArchive(7, 300, today);
  const csv = exportCsv(data.expenses, data.categories, today, data.funds, data.merchants, undefined, 'EUR', data.trips);
  const back = csvToImport(csv, { categories: data.categories, funds: data.funds, merchants: data.merchants ?? [] }, today);
  const text = (date: string, amount: bigint | number) => `${date} ${amount}`;
  assert.deepEqual(back.skipped, []);
  assert.deepEqual(back.data.expenses.map((e) => text(e.expense_date, e.amount_minor)).sort(), data.expenses.flatMap((e) => expectedPayments(e, today)).map((p) => text(p.date, p.amount)).sort());
  assert.deepEqual(new Set(back.data.expenses.map((e) => e.id)).size, back.data.expenses.length);
});

// ---- Dates ----

test('integrità: le date civili non cambiano con il fuso né con l’ora legale', async () => {
  const data = syntheticArchive(21, 200, '2026-10-31');
  const figures = () => JSON.stringify([expandOccurrences(data.expenses, '2026-10-31'), monthOverview({ funds: data.funds, movements: data.movements, expenses: data.expenses }, '2026-10', '2026-10-31')]);
  const rome = figures();
  for (const zone of ['Pacific/Pago_Pago', 'America/New_York', 'UTC', 'Asia/Kolkata', 'Australia/Lord_Howe', 'Pacific/Kiritimati']) await inZone(zone, () => { assert.equal(figures(), rome, zone); });
  await inZone('Europe/Rome', () => {
    for (const [instant, date] of [['2026-03-29T00:59:59Z', '2026-03-29'], ['2026-03-29T01:00:00Z', '2026-03-29'], ['2026-03-28T23:00:00Z', '2026-03-29'], ['2026-10-25T22:59:59Z', '2026-10-25'],
      ['2026-10-25T23:00:00Z', '2026-10-26'], ['2026-12-31T22:59:59Z', '2026-12-31'], ['2026-12-31T23:00:00Z', '2027-01-01'], ['2028-02-28T23:00:00Z', '2028-02-29']] as const) assert.equal(civilToday(new Date(instant)), date, instant);
  });
});

test('integrità: un acquisto conta una sola volta mentre passano i giorni', () => {
  const data = syntheticArchive(31, 60, '2024-01-15', 2);
  let previous = new Set<string>();
  for (let day = '2024-01-15'; day <= '2025-03-02'; day = addDays(day, 1)) {
    const keys = expandOccurrences(data.expenses, day).map((o) => `${o.expenseId} ${o.date} ${o.amount_minor}`);
    const now = new Set(keys);
    assert.equal(now.size, keys.length, day);
    for (const key of previous) assert.ok(now.has(key), `${day}: ${key}`);
    for (const key of now) if (!previous.has(key) && previous.size) assert.ok(key.includes(` ${day} `), `${day}: ${key}`);
    previous = now;
  }
});
