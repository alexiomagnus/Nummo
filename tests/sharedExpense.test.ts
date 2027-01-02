import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { alignCategoriesByName, exportCsv, makeBackup, parseBackup, planImport } from '../src/domain/backup.ts';
import { csvOverlap, csvToImport } from '../src/domain/csvImport.ts';
import { emptyFund, fundInUse, fundMonth, type Fund } from '../src/domain/funds.ts';
import { repaymentFund, checkSharedEntry, checkSharedGroup, memberName, decodePeople, decodeShares, encodePeople, encodeShares, entryRemoval, equalShares, isEqualSplit, parseSharedEntryData, parseSharedGroupData,
  settlements, sharedBalances, sharedCash, sharedSpending, tapPerson, type SharedEntry, type SharedGroup, type SplitChoice } from '../src/domain/sharedExpense.ts';
import { createMemoryDatabase } from '../src/services/localDatabase.ts';
import { createLocalStore } from '../src/services/localStore.ts';
import { repaymentText } from '../src/features/shared/sharedText.ts';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [me, marco, sara, casa, fundId, food] = [1, 2, 3, 4, 5, 6].map(uuid) as [string, string, string, string, string, string];
const at = '2026-12-01T10:00:00.000Z';
const group: SharedGroup = { id: casa, name: 'Casa', self_id: me, people: [{ id: marco, name: 'Marco' }, { id: sara, name: 'Sara' }], created_at: at };
const entry = (n: number, patch: Partial<SharedEntry> = {}): SharedEntry => ({ id: uuid(100 + n), group_id: casa, kind: 'expense', amount_minor: 3000, date: '2026-12-05', description: `Spesa ${n}`,
  payer_id: me, shares: [{ person_id: me, amount_minor: 1000 }, { person_id: marco, amount_minor: 1000 }, { person_id: sara, amount_minor: 1000 }], category_id: food, fund_id: fundId, created_at: at, ...patch });
const settlement = (n: number, from: string, to: string, amount: number, patch: Partial<SharedEntry> = {}) =>
  entry(n, { kind: 'settlement', amount_minor: amount, description: '', payer_id: from, shares: [{ person_id: to, amount_minor: amount }], category_id: null, ...patch });

test('parti uguali: la somma è sempre l’importo, i centesimi rimasti ai primi', () => {
  assert.deepEqual(equalShares(1000, [me, marco, sara])!.map((s) => s.amount_minor), [334, 333, 333]);
  for (let total = 1; total < 400; total++) for (let people = 1; people <= 10; people++) {
    const shares = equalShares(total, Array.from({ length: people }, (_, i) => uuid(i)));
    if (total < people) assert.equal(shares, null);
    else { assert.equal(shares!.reduce((sum, s) => sum + s.amount_minor, 0), total); assert.ok(shares!.every((s) => s.amount_minor > 0)); }
  }
  assert.equal(equalShares(100, []), null);
  assert.equal(isEqualSplit({ amount_minor: 1000, shares: equalShares(1000, [me, marco, sara])! }), true);
  // The extra cent on someone else is a choice, kept as custom.
  assert.equal(isEqualSplit({ amount_minor: 1001, shares: [{ person_id: me, amount_minor: 500 }, { person_id: marco, amount_minor: 501 }] }), false);
});

test('saldi: somma zero, rimborsi minimi che riportano tutti in pari', () => {
  const entries = [entry(1), entry(2, { payer_id: marco, amount_minor: 900, shares: equalShares(900, [me, marco, sara])!, fund_id: null })];
  const balances = sharedBalances(group, entries);
  assert.deepEqual([...balances], [[me, 1700], [marco, -400], [sara, -1300]]);
  const debts = settlements(balances);
  assert.deepEqual(debts, [{ from: sara, to: me, amount_minor: 1300 }, { from: marco, to: me, amount_minor: 400 }]);
  const settled = [...entries, ...debts.map((d, i) => settlement(10 + i, d.from, d.to, d.amount_minor))];
  assert.deepEqual([...sharedBalances(group, settled).values()], [0, 0, 0]);
  assert.deepEqual(settlements(sharedBalances(group, settled)), []);
  // Entries of another group never count.
  assert.deepEqual([...sharedBalances(group, [entry(3, { group_id: uuid(99) })]).values()], [0, 0, 0]);
});

test('quota e cassa: la spesa è la mia quota, il fondo segue i soldi, il rimborso non è una spesa', () => {
  const fund: Fund = { ...emptyFund('Conto', '2026-01-01', 0), id: fundId, initial_minor: 100000, created_at: at };
  const month = (entries: SharedEntry[]) => {
    const shared = { groups: [group], entries };
    return fundMonth({ funds: [fund], movements: [], expenses: sharedSpending(shared), cash: sharedCash(shared) }, fundId, '2026-12', '2026-12-26')!;
  };
  const paid = month([entry(1)]);
  assert.deepEqual([paid.spent, paid.sharedOut, paid.sharedIn, paid.balance], [1000, 2000, 0, 97000]);
  const back = month([entry(1), settlement(2, marco, me, 1000), settlement(3, sara, me, 1000)]);
  assert.deepEqual([back.spent, back.sharedOut, back.sharedIn, back.balance], [1000, 2000, 2000, 99000]);
  // Paid by someone else: spent at once, without a fund; the fund drops only when it is given back.
  const theirs = entry(4, { payer_id: marco, fund_id: fundId });
  assert.deepEqual([sharedSpending({ groups: [group], entries: [theirs] })[0]!.fund_id, month([theirs]).balance], [null, 100000]);
  const given = month([theirs, settlement(5, me, marco, 1000)]);
  assert.deepEqual([given.spent, given.sharedOut, given.balance], [0, 1000, 99000]);
  // Paid for the others only: no spending, all of it advanced.
  const forOthers = entry(6, { shares: [{ person_id: marco, amount_minor: 3000 }] });
  assert.deepEqual(sharedSpending({ groups: [group], entries: [forOthers] }), []);
  assert.equal(month([forOthers]).balance, 97000);
  assert.equal(fundInUse(fundId, { movements: [], expenses: [], cash: sharedCash({ groups: [group], entries: [forOthers] }) }), true);
  // Left behind by a deleted group: ignored.
  assert.deepEqual([sharedSpending({ groups: [], entries: [entry(1)] }), sharedCash({ groups: [], entries: [entry(1)] })], [[], []]);
});

test('validazione: quote che non tornano, persone estranee, nomi doppi e codifica compatta', () => {
  assert.ok(parseSharedEntryData(entry(1)));
  for (const patch of [{ amount_minor: 2999 }, { shares: [] }, { description: '' }, { date: '2026-02-30' }, { payer_id: 'x' },
    { shares: [{ person_id: me, amount_minor: 1500 }, { person_id: me, amount_minor: 1500 }] }]) assert.equal(parseSharedEntryData(entry(1, patch)), null, JSON.stringify(patch));
  assert.equal(parseSharedEntryData(settlement(1, me, me, 100)), null, 'rimborso a sé stessi');
  assert.throws(() => checkSharedEntry(entry(1, { payer_id: uuid(50) }), group, '2026-12-26'), /non è più nel gruppo/);
  assert.throws(() => checkSharedEntry(entry(1), null, '2026-12-26'), /non esiste più/);
  assert.throws(() => checkSharedEntry(entry(1), group, '2026-12-04'), /non valida/);
  assert.equal(parseSharedGroupData({ ...group, people: [{ id: marco, name: 'Marco' }, { id: sara, name: 'marco' }] }), null);
  assert.equal(parseSharedGroupData({ ...group, people: [] }), null);
  assert.ok(parseSharedGroupData({ ...group, people: [] }, true));
  assert.equal(memberName('  Maria ', ['Emma']), 'Maria');
  assert.equal(memberName('maria', ['Maria', 'Maria 2']), 'maria 3');
  assert.equal(memberName('a'.repeat(50), ['a'.repeat(40)]), 'a'.repeat(38) + ' 2');
  assert.throws(() => memberName(' ', []));
  assert.throws(() => checkSharedGroup({ ...group, people: [group.people[0]] }, group, [entry(1)]), /non si può togliere/);
  assert.ok(checkSharedGroup({ ...group, people: [group.people[0]] }, group, []));
  const people = [{ id: marco, name: 'Marco: "B"; x' }, { id: sara, name: 'Zoë' }];
  assert.deepEqual(decodePeople(encodePeople(people)), people);
  assert.deepEqual(decodeShares(encodeShares(entry(1).shares)), entry(1).shares);
  assert.deepEqual([decodeShares('x'), decodeShares(`${me}:0`), decodePeople('abc')], [null, null, null]);
});

test('backup v14: andata e ritorno, unione ripetibile, conflitto, file precedenti e gruppi mancanti rifiutati', () => {
  const categories = [{ id: food, label: 'Alimentari', icon: 'cart' as const }];
  const shared = { groups: [group], entries: [entry(1), settlement(2, marco, me, 1000)] };
  const file = JSON.parse(makeBackup({ expenses: [], categories, shared }, new Date(at)));
  const data = parseBackup(file);
  assert.equal(file.version, 16);
  assert.equal(makeBackup(data, new Date(at)), makeBackup({ expenses: [], categories, shared }, new Date(at)));
  const empty = planImport(data, { expenses: [], categories: [] }, 'merge');
  assert.deepEqual([empty.addSharedGroups.length, empty.addSharedEntries.length], [1, 2]);
  const repeated = planImport(data, { expenses: [], categories, shared }, 'merge');
  assert.deepEqual([repeated.addSharedGroups.length, repeated.addSharedEntries.length, repeated.conflicts.length], [0, 0, 0]);
  const changed = { ...shared, entries: [entry(1, { description: 'Altro' }), shared.entries[1]!] };
  assert.deepEqual(planImport(data, { expenses: [], categories, shared: changed }, 'merge').conflicts.map((c) => c.kind), ['sharedEntry']);
  assert.deepEqual(planImport(parseBackup(JSON.parse(makeBackup({ expenses: [], categories }))), { expenses: [], categories, shared }, 'replace').removeSharedGroupIds, [casa]);
  assert.throws(() => parseBackup({ ...file, version: 13 }), /versione 14/);
  assert.throws(() => parseBackup({ ...file, shared: { ...file.shared, groups: [] } }), /condivise/);
  // Another archive with its own "Alimentari": the entries follow it.
  const aligned = alignCategoriesByName(data, [{ id: uuid(77), label: 'alimentari', icon: 'cart' }]).data;
  assert.equal(aligned.shared!.entries.find((e) => e.kind === 'expense')!.category_id, uuid(77));
});

test('CSV: contiene la mia quota e non si reimporta come doppione', () => {
  const shared = { groups: [group], entries: [entry(1), settlement(2, marco, me, 1000)] };
  const categories = [{ id: food, label: 'Alimentari', icon: 'cart' as const }];
  const csv = exportCsv([], categories, '2026-12-26', [{ id: fundId, name: 'Conto' }], [], shared);
  const rows = csv.trim().split('\r\n').slice(1);
  assert.equal(rows.length, 1, 'il rimborso non è una spesa');
  assert.match(rows[0]!, /Spesa 1.*Alimentari.*10,00;EUR.*Conto/);
  const { data } = csvToImport(csv, { categories, funds: [{ id: fundId, name: 'Conto' }], merchants: [] }, '2026-12-26');
  const overlap = csvOverlap(data, sharedSpending(shared), '2026-12-26');
  assert.deepEqual([overlap.fresh.expenses.length, overlap.duplicates], [0, ['Spesa 1']]);
});

test('archivio locale: revisioni, ripetizione, persone in uso, eliminazione con le spese, unione e sostituzione', async () => {
  const store = createLocalStore(createMemoryDatabase(), null);
  const { id, created_at: _at, ...data } = group;
  const observed = async () => {
    let groups: Parameters<Parameters<typeof store.watchSharedGroups>[0]>[0]['records'] = [], entries: Parameters<Parameters<typeof store.watchSharedEntries>[0]>[0]['records'] = [];
    const stops = [store.watchSharedGroups((s) => { groups = s.records; }, assert.ifError), store.watchSharedEntries((s) => { entries = s.records; }, assert.ifError)];
    await new Promise((resolve) => setTimeout(resolve, 5));
    stops.forEach((stop) => stop());
    return { groups, entries };
  };
  await store.saveSharedGroup(id, data);
  await store.saveSharedGroup(id, data);
  const { id: entryId, created_at: _created, ...fields } = entry(1);
  await store.saveSharedEntry(entryId, fields);
  await store.saveSharedEntry(entryId, fields);
  const first = await observed();
  assert.deepEqual([first.groups.length, first.entries.length, first.entries[0]!.revision], [1, 1, 1]);
  await store.saveSharedEntry(entryId, { ...fields, description: 'Bollette' }, first.entries[0]);
  await assert.rejects(store.saveSharedEntry(entryId, { ...fields, description: 'Vecchia' }, first.entries[0]));
  await assert.rejects(store.saveSharedEntry(randomUUID(), { ...fields, group_id: randomUUID() }), /non esiste più/);
  const current = await observed();
  assert.equal(current.entries[0]!.description, 'Bollette');
  await assert.rejects(store.saveSharedGroup(id, { ...data, people: [data.people[0]!] }, current.groups[0]), /non si può togliere/);
  const json = makeBackup(await store.exportSnapshot());
  await store.removeSharedGroup(current.groups[0]!);
  assert.deepEqual((await store.exportSnapshot()).shared, { groups: [], entries: [] });
  const file = parseBackup(JSON.parse(json));
  const bring = (mode: 'merge' | 'replace', from = file) => store.importRecords(from.expenses, from.categories, mode, from.funds, from.movements, from.lists, from.budget,
    from.merchants, from.templates, from.receipts, undefined, from.shared);
  await bring('merge');
  await bring('merge');
  assert.equal(makeBackup(await store.exportSnapshot(), new Date(JSON.parse(json).exported_at)), json);
  await bring('replace', parseBackup(JSON.parse(makeBackup({ expenses: [], categories: [] }))));
  assert.deepEqual((await store.exportSnapshot()).shared, { groups: [], entries: [] });
});

test('esercente: facoltativo, solo nelle spese, in CSV e backup v16, aggiunto e tolto nell’archivio locale', async () => {
  assert.equal(parseSharedEntryData(entry(1, { merchant: 'Da Mario' }))!.merchant, 'Da Mario');
  assert.ok(!('merchant' in parseSharedEntryData(entry(1))!), 'le voci precedenti restano uguali');
  for (const merchant of ['', ' Da Mario', 'Da  Mario', 'x'.repeat(61), 5 as never]) assert.equal(parseSharedEntryData(entry(1, { merchant })), null, String(merchant));
  assert.equal(parseSharedEntryData(settlement(2, marco, me, 1000, { merchant: 'Da Mario' })), null);
  const shared = { groups: [group], entries: [entry(1, { merchant: 'Da Mario' })] };
  const categories = [{ id: food, label: 'Alimentari', icon: 'cart' as const }];
  assert.match(exportCsv([], categories, '2026-12-26', [], [], shared), /Da Mario/);
  const file = JSON.parse(makeBackup({ expenses: [], categories, shared }));
  assert.equal(parseBackup(file).shared!.entries[0]!.merchant, 'Da Mario');
  assert.throws(() => parseBackup({ ...file, version: 15 }), /versione 16/);
  assert.ok(parseBackup({ ...JSON.parse(makeBackup({ expenses: [], categories, shared: { groups: [group], entries: [entry(1)] } })), version: 15 }));
  const store = createLocalStore(createMemoryDatabase(), null);
  const { id, created_at: _at, ...data } = group;
  await store.saveSharedGroup(id, data);
  const { id: entryId, created_at: _created, ...fields } = entry(1);
  await store.saveSharedEntry(entryId, { ...fields, merchant: 'Da Mario' });
  const saved = async () => (await store.exportSnapshot()).shared.entries[0]!;
  assert.equal((await saved()).merchant, 'Da Mario');
  await store.saveSharedEntry(entryId, fields, await saved());
  assert.ok(!('merchant' in await saved()));
});

test('tocco sulle persone: divide, ha pagato, non divide, e qualcuno ha sempre pagato', () => {
  const taps = (...people: string[]) => {
    const { payer, excluded } = people.reduce<SplitChoice>(tapPerson, { payer: me, previous: null, excluded: new Set() });
    return { payer, excluded: [...excluded] };
  };
  assert.deepEqual(taps(marco), { payer: marco, excluded: [] });
  assert.deepEqual(taps(marco, marco), { payer: me, excluded: [marco] }); // The payment goes back to who had it.
  assert.deepEqual(taps(marco, marco, marco), { payer: me, excluded: [] });
  // Nobody paid before: the payer stays, and only stops splitting.
  assert.deepEqual(taps(me), { payer: me, excluded: [me] });
  assert.deepEqual(taps(me, me), { payer: me, excluded: [] });
  // Leaving out one person after another keeps the payer.
  assert.deepEqual(taps(marco, marco, sara, sara), { payer: me, excluded: [marco, sara] });
  // The payment goes back to the last payer, not to the first.
  assert.deepEqual(taps(marco, sara, sara), { payer: marco, excluded: [sara] });
});

test('eliminare una spesa: i rimborsi vanno con lei solo se sono sicuramente i suoi', () => {
  const lone = entry(1), back = settlement(2, marco, me, 1000);
  const only = entryRemoval(group, [lone, back], lone);
  assert.equal(only.linked, true);
  assert.deepEqual(only.repayments, [back]);
  assert.deepEqual(only.debts, [{ from: me, to: marco, amount_minor: 1000 }]);
  // Given back in two times, and by both people.
  assert.equal(entryRemoval(group, [lone, settlement(2, marco, me, 400), settlement(3, marco, me, 600), settlement(4, sara, me, 1000)], lone).linked, true);
  // Another expense, a different amount, the other way round, nothing given back.
  for (const rest of [[entry(5), back], [settlement(2, marco, me, 900)], [settlement(2, me, marco, 1000)], [settlement(2, marco, sara, 1000)], []]) assert.equal(entryRemoval(group, [lone, ...rest], lone).linked, false);
  // Another group never counts.
  assert.equal(entryRemoval(group, [lone, back, entry(6, { group_id: uuid(99) })], lone).linked, true);
});

test('spesa e rimborsi si eliminano insieme o per niente', async () => {
  const store = createLocalStore(createMemoryDatabase(), null);
  const { id, created_at: _, ...data } = group;
  await store.saveSharedGroup(id, data);
  const fields = ({ id: _id, created_at: _at, ...rest }: SharedEntry) => ({ ...rest, date: '2026-12-05', category_id: null, fund_id: null });
  const expense = randomUUID(), back = randomUUID();
  await store.saveSharedEntry(expense, fields(entry(1)));
  await store.saveSharedEntry(back, fields(settlement(2, marco, me, 1000)));
  const read = async () => (await store.exportSnapshot()).shared.entries as unknown as Parameters<typeof store.removeSharedEntry>[0][];
  const find = async (wanted: string) => (await read()).find((e) => e.id === wanted)!;
  await assert.rejects(store.removeSharedEntry(await find(expense), [{ ...await find(back), revision: 7 }]));
  assert.equal((await read()).length, 2);
  await store.removeSharedEntry(await find(expense), [await find(back)]);
  assert.equal((await read()).length, 0);
});

test("rimborso in elenco: l'altra persona e il verso dei soldi", () => {
  const group = { self_id: 'me', people: [{ id: 'a', name: 'Emma' }, { id: 'b', name: 'Leo' }] } as unknown as Parameters<typeof repaymentText>[0];
  const t = ((text: string, values: Record<string, string> = {}) => text.replace('{p0}', values.p0 ?? '')) as Parameters<typeof repaymentText>[2];
  const way = (from: string, to: string) => repaymentText(group, { payer_id: from, shares: [{ person_id: to, amount_minor: 100 }] }, t);
  assert.deepEqual(way('a', 'me'), { person: 'Emma', label: 'Ti ha rimborsato', way: 'received' });
  assert.deepEqual(way('me', 'b'), { person: 'Leo', label: 'Rimborso dato', way: 'given' });
  assert.deepEqual(way('a', 'b'), { person: 'Emma', label: 'Ha rimborsato Leo', way: 'others' });
});

test('the repayment leaves the fund planned on the expenses others paid since the owner was last even', () => {
  const other = uuid(77), when = (n: number) => `2026-12-${String(n).padStart(2, '0')}T10:00:00.000Z`;
  const theirs = (n: number, fund_id: string | null, patch: Partial<SharedEntry> = {}) => entry(n, { payer_id: marco, fund_id, created_at: when(n), ...patch });
  assert.equal(repaymentFund(group, []), undefined);
  assert.equal(repaymentFund(group, [theirs(1, null)]), undefined);
  assert.equal(repaymentFund(group, [theirs(1, fundId), theirs(2, fundId)]), fundId);
  // Different funds, or one still without: nothing is guessed.
  assert.equal(repaymentFund(group, [theirs(1, fundId), theirs(2, other)]), null);
  assert.equal(repaymentFund(group, [theirs(1, fundId), theirs(2, null)]), null);
  // Already given back: only what came after counts, also with an older date.
  const settled = { ...settlement(3, me, marco, 1000), created_at: when(3) };
  assert.equal(repaymentFund(group, [theirs(1, other), settled, theirs(4, fundId, { date: '2026-11-01' })]), fundId);
  assert.equal(repaymentFund(group, [theirs(1, other), settled]), undefined);
  // Expenses without a share of the owner and those of other groups do not count.
  assert.equal(repaymentFund(group, [theirs(1, fundId), theirs(2, other, { shares: [{ person_id: sara, amount_minor: 3000 }] }), theirs(4, other, { group_id: uuid(99) })]), fundId);
  // In a synced group the fund is kept apart from the entry.
  assert.equal(repaymentFund(group, [theirs(1, null)], () => fundId), fundId);
});
