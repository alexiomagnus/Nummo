import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { exportCsv, makeBackup, parseBackup, planImport } from '../src/domain/backup.ts';
import { parseExpenseRequest, type ExpenseRecord } from '../src/domain/contract.ts';
import { hasAmounts } from '../src/domain/currency.ts';
import { decodeOriginal, encodeOriginal, fromHome, impliedRate, isRate, normalizeRate, parseOriginal, rateFromText, rateOfNumber, rateText, rateUnit, toHome } from '../src/domain/exchange.ts';
import { dataOf } from '../src/domain/expense.ts';
import { civilToday } from '../src/domain/policy.ts';
import { currentTrip, paidAbroad, parseTrip, sortTrips, tripDays, tripPhase, tripsUnderway, tripTotals, type Trip, type TripData } from '../src/domain/trip.ts';
import { fetchRate, isFresh, knownRate, rateFreshMs, ratesKey, rememberRate } from '../src/services/exchangeRate.ts';
import { createMemoryDatabase } from '../src/services/localDatabase.ts';
import { createLocalStore } from '../src/services/localStore.ts';

const london: TripData = { name: 'Londra', currency: 'GBP', start_date: '2026-12-24', end_date: '2026-12-30', rate: '1.1955', archived: false };
const trip = (extra: Partial<Trip> = {}): Trip => ({ ...london, id: randomUUID(), created_at: '2026-12-01T10:00:00.000Z', ...extra });
const record = (extra: Partial<ExpenseRecord> = {}): ExpenseRecord => ({ id: randomUUID(), created_at: '2026-12-25T10:00:00.000Z', amount_minor: 5798, currency: 'EUR', description: 'Cena', category_id: null, expense_date: '2026-12-25',
  recurrence: null, price_changes: [], status_changes: [], fund_id: null, list_id: null, list_items: [], source: 'web_app', schema_version: 1, ...extra });
const paid = { currency: 'GBP' as const, amount_minor: 4850, rate: '1.1955' };

test('cambio: una sola forma scritta, da testo e da numero', () => {
  for (const [text, rate] of [['1,1955', '1.1955'], ['01.20', '1.2'], ['173,', '173'], [' 0.0057726 ', '0.0057726'], ['0,00000000001', null], ['0', null], ['0,00', null], ['', null], ['1.2.3', null], ['-1', null], ['1e3', null]] as const) {
    assert.equal(normalizeRate(text), rate, text);
  }
  assert.equal(rateOfNumber(0.000050743), '0.000050743');
  assert.equal(rateOfNumber(19707), '19707');
  for (const bad of [0, -1, NaN, Infinity, 1e12]) assert.equal(rateOfNumber(bad), null);
  for (const bad of ['0', '0.0', '01', '1.', '1.20', '1,2', 1.2, null]) assert.equal(isRate(bad), false, String(bad));
});

test('conversione esatta: arrotondamento al centesimo, valute senza decimali, mai zero, oltre il massimo', () => {
  assert.equal(toHome(4850, '1.1955', 'EUR'), 5798); // 57,98175
  assert.equal(toHome(2400, '1.1955', 'EUR'), 2869);
  assert.equal(toHome(100, '1.005', 'EUR'), 101); // 1,005 would round down in floating point
  assert.equal(toHome(10_000_000, '0.000050743', 'EUR'), 507);
  assert.equal(toHome(100, '0.000050743', 'EUR'), 1);
  assert.equal(toHome(1000, '173.23', 'JPY'), 173200);
  assert.equal(fromHome(14200, '1.1955', 'GBP'), 11878);
  assert.equal(fromHome(1000, '0.0057726', 'JPY'), 173200);
  assert.equal(toHome(99_999_999_999, '1.1955', 'EUR'), null);
  const charged = impliedRate(5900, 4850)!;
  assert.equal(toHome(4850, charged, 'EUR'), 5900);
  assert.equal(impliedRate(507, 10_000_000), '0.0000507');
});

test('cambio nel campo: per 100 o 10.000 unità quando una sola vale pochi centesimi', () => {
  assert.deepEqual(['1.1955', '0.0057726', '0.000050743', '19707'].map(rateUnit), [1, 100, 10000, 1]);
  assert.equal(rateText('0.0057726', 100, ','), '0,57726');
  assert.equal(rateText('0.000050743', 10000, '.'), '0.50743');
  assert.equal(rateText('1.1955', 1, ','), '1,1955');
  for (const rate of ['1.1955', '0.0057726', '0.000050743', '19707', '12.5']) assert.equal(rateFromText(rateText(rate, rateUnit(rate), ','), rateUnit(rate)), rate);
  assert.equal(rateFromText('0,58', 100), '0.0058');
  assert.equal(rateFromText('boh', 100), null);
});

test('importo originale: forma compatta di Firestore e dati non validi', () => {
  assert.deepEqual(parseOriginal(decodeOriginal(encodeOriginal(paid))), paid);
  for (const bad of ['GBP:0:1.2', 'GBP:10', 'GBP:10:1.2:3', 'XXX:10:1.2', '']) assert.equal(parseOriginal(decodeOriginal(bad)), null, bad);
  const request = { ...dataOf(record({ trip_id: randomUUID(), original: paid })), expense_id: randomUUID() };
  const now = new Date('2026-12-27T12:00:00Z');
  assert.deepEqual(parseExpenseRequest(request, now), request);
  assert.equal(parseExpenseRequest({ ...request, original: { ...paid, currency: 'EUR' } }, now), null);
  assert.equal(parseExpenseRequest({ ...request, trip_id: 'x' }, now), null);
  assert.equal(parseExpenseRequest({ ...request, recurrence: 'monthly' }, now), null);
});

test('viaggio: fasi, ordine e scelta automatica', () => {
  const phase = (extra: Partial<Trip>, today = '2026-12-27') => tripPhase(trip(extra), today);
  assert.deepEqual(phase({}), { kind: 'ongoing', days: 3 });
  assert.deepEqual(phase({}, '2026-12-30'), { kind: 'ongoing', days: 0 });
  assert.deepEqual(phase({}, '2026-12-31'), { kind: 'ended' });
  assert.deepEqual(phase({}, '2026-12-23'), { kind: 'future', days: 1 });
  assert.deepEqual(phase({ end_date: null }), { kind: 'open' });
  assert.deepEqual(phase({ archived: true }), { kind: 'archived' });
  const open = trip({ end_date: null, start_date: '2026-12-26' }), dated = trip(), future = trip({ start_date: '2027-03-01', end_date: null }), later = trip({ start_date: '2027-05-01', end_date: null }), ended = trip({ end_date: '2026-12-25' }), old = trip({ archived: true });
  const all = [later, old, ended, future, open, dated];
  assert.equal(currentTrip(all, '2026-12-27'), dated);
  assert.equal(currentTrip([old, ended, future], '2026-12-27'), null);
  const underway = tripsUnderway(all, '2026-12-27');
  assert.equal(underway[0], dated);
  assert.ok(underway.length > 1 && !underway.includes(ended) && !underway.includes(future));
  assert.deepEqual(sortTrips(all, '2026-12-27'), { active: [open, dated, future, later, ended], archived: [old] });
  assert.equal(parseTrip({ ...dated, end_date: '2026-12-01' }), null);
  assert.equal(parseTrip({ ...dated, name: ' Londra' }), null);
});

test('totali del viaggio: valuta locale, spese pagate in euro al cambio del viaggio', () => {
  const totals = tripTotals([record({ original: paid }), record({ amount_minor: 14200 })], london, 'EUR');
  assert.deepEqual(totals, { local: 4850 + 11878, home: 5798 + 14200, atHome: 14200 });
  assert.deepEqual(tripTotals([record()], { currency: 'EUR', rate: '1' }, 'EUR'), { local: 5798, home: 5798, atHome: 0 });
  assert.deepEqual(paidAbroad(4850, 'GBP', '1.1955', 'EUR'), { amount_minor: 5798, currency: 'EUR', original: paid });
  assert.deepEqual(paidAbroad(4850, 'EUR', '1.1955', 'EUR'), { amount_minor: 4850, currency: 'EUR' });
});

test('archivio locale: valuta bloccata con spese, conflitti, eliminazione che lascia le spese, backup e CSV', async () => {
  const store = createLocalStore(createMemoryDatabase(), null);
  const id = randomUUID();
  await store.saveTrip(id, london);
  await store.saveTrip(id, london);
  const first = (await store.exportSnapshot()).trips[0]!;
  assert.equal(first.revision, 1);
  assert.equal(hasAmounts(await store.exportSnapshot()), true);
  await store.saveTrip(id, { ...london, currency: 'USD' }, first);
  await assert.rejects(store.saveTrip(id, london, first), /cambiati/);
  await store.saveTrip(id, london, (await store.exportSnapshot()).trips[0]);
  const today = civilToday();
  await store.createExpense({ ...dataOf(record({ expense_date: today, trip_id: id, original: paid })), expense_id: randomUUID() });
  const current = await store.exportSnapshot();
  await assert.rejects(store.saveTrip(id, { ...london, currency: 'USD' }, current.trips[0]), /non si può cambiare/);
  assert.match(exportCsv(current.expenses, [], today, [], [], undefined, 'EUR', current.trips), /Cambio\r\n.*"Londra";48,50;GBP;1,1955\r\n$/);
  assert.doesNotMatch(exportCsv([record()], [], today), /Viaggio/);
  const file = JSON.parse(makeBackup(current));
  const data = parseBackup(file);
  assert.deepEqual(data.expenses[0]!.original, paid);
  assert.throws(() => parseBackup({ ...file, version: 14 }), /versione 15/);
  assert.throws(() => parseBackup({ ...file, trips: [file.trips[0], file.trips[0]] }), /Viaggi nel backup/);
  assert.deepEqual([planImport(data, current, 'merge').sameTrips, planImport(data, current, 'merge').conflicts.length], [1, 0]);
  assert.equal(planImport({ ...data, trips: [{ ...data.trips![0]!, rate: '2' }] }, current, 'merge').conflicts[0]?.kind, 'trip');
  await store.removeTrip(current.trips[0]!);
  const left = await store.exportSnapshot();
  assert.deepEqual([left.trips.length, left.expenses[0]!.trip_id], [0, id]);
  await store.importRecords(data.expenses, [], 'merge', [], [], [], undefined, [], [], [], undefined, undefined, 'EUR', data.trips);
  assert.equal((await store.exportSnapshot()).trips[0]!.name, 'Londra');
});

test('servizio dei cambi: solo i due codici, risposte inattese rifiutate', async () => {
  const seen: string[] = [];
  const answer = (body: unknown, ok = true) => (async (url: string, init: RequestInit) => { seen.push(url); assert.equal(init.credentials, 'omit'); return { ok, json: async () => body }; }) as unknown as typeof fetch;
  const row = { date: '2026-12-28', base: 'GBP', quote: 'EUR', rate: 1.1955 };
  assert.deepEqual(await fetchRate('GBP', 'EUR', answer([row]), '2026-12-28'), { rate: '1.1955', date: '2026-12-28' });
  assert.equal((await fetchRate('GBP', 'EUR', answer([row]), '2026-12-27')).date, '2026-12-27', 'mai una data futura');
  assert.deepEqual([...new Set(seen)], ['https://api.frankfurter.dev/v2/rates?base=GBP&quotes=EUR']);
  for (const bad of [[], {}, null, [{ ...row, rate: 0 }], [{ ...row, rate: '1' }], [{ ...row, quote: 'USD' }], [{ ...row, date: 'x' }]]) await assert.rejects(fetchRate('GBP', 'EUR', answer(bad)), /scrivilo a mano/);
  await assert.rejects(fetchRate('GBP', 'EUR', answer([row], false)), /scrivilo a mano/);
  await assert.rejects(fetchRate('GBP', 'EUR', (async () => { throw new TypeError('offline'); }) as unknown as typeof fetch), /scrivilo a mano/);
});

test('cambio del giorno: ultimo ricevuto per coppia, vecchio dopo sei ore, dati rovinati ignorati', () => {
  const values = new Map<string, string>();
  const memory = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } };
  assert.equal(knownRate('GBP', 'EUR', memory), null);
  rememberRate('GBP', 'EUR', '1.1955', memory, 1000);
  rememberRate('JPY', 'EUR', '0.0057726', memory, 2000);
  const known = knownRate('GBP', 'EUR', memory);
  assert.deepEqual(known, { rate: '1.1955', at: 1000 });
  assert.deepEqual([isFresh(known, 1000), isFresh(known, 999), isFresh(known, 1000 + rateFreshMs), isFresh(null)], [true, false, false, false]);
  values.set(ratesKey, JSON.stringify({ 'GBP-EUR': { rate: '0', at: 1 } }));
  assert.equal(knownRate('GBP', 'EUR', memory), null);
  values.set(ratesKey, '{');
  rememberRate('GBP', 'EUR', '1.2', memory, 3000);
  assert.equal(knownRate('GBP', 'EUR', memory)?.rate, '1.2');
});

test('viaggio: il cambio scritto a mano resta segnato, anche nel backup', () => {
  const fixed = trip({ fixed_rate: true });
  assert.deepEqual(parseTrip(fixed), fixed);
  assert.equal('fixed_rate' in parseTrip(trip())!, false);
  assert.equal(parseTrip({ ...fixed, fixed_rate: false }), null);
  assert.equal(parseBackup(JSON.parse(makeBackup({ expenses: [], categories: [], trips: [fixed] }))).trips?.[0]?.fixed_rate, true);
});

test('viaggio: Paese facoltativo, conservato nel backup', () => {
  const uk = trip({ country: 'GB', name: 'Capodanno' });
  assert.deepEqual(parseTrip(uk), uk);
  for (const country of ['gb', 'GBR', '', null]) assert.equal(parseTrip({ ...uk, country }), null);
  assert.equal(parseBackup(JSON.parse(makeBackup({ expenses: [], categories: [], trips: [uk] }))).trips?.[0]?.country, 'GB');
});

test('andamento del viaggio: dalla partenza a oggi o alla fine, con i giorni vuoti e quanto pagato prima', () => {
  const paidOn = (date: string, amount_minor = 100) => ({ date, amount_minor });
  const span = (days: { date: string }[]) => [days[0]?.date, days.at(-1)?.date, days.length];
  assert.deepEqual(tripDays([], london, '2026-12-26'), []);
  assert.deepEqual(tripDays([paidOn('2026-12-25'), paidOn('2026-12-25', 50)], london, '2026-12-26'),
    [{ date: '2026-12-24', total: 0 }, { date: '2026-12-25', total: 150 }, { date: '2026-12-26', total: 0 }]);
  assert.deepEqual(span(tripDays([paidOn('2026-12-25')], london, '2027-02-01')), ['2026-12-24', '2026-12-30', 7]);
  assert.deepEqual(span(tripDays([paidOn('2026-12-20'), paidOn('2027-01-02')], london, '2027-02-01')), ['2026-12-20', '2027-01-02', 14]);
  // Not started yet: only what is already paid.
  assert.deepEqual(span(tripDays([paidOn('2026-12-01'), paidOn('2026-12-03')], london, '2026-12-10')), ['2026-12-01', '2026-12-03', 3]);
  assert.deepEqual(span(tripDays([paidOn('2026-12-25')], { ...london, end_date: null }, '2026-12-27')), ['2026-12-24', '2026-12-27', 4]);
});
