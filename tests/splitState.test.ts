import assert from 'node:assert/strict';
import test from 'node:test';
import { evenSplit, leftOut, moveShare, parseSplitState, shareSnap, splitOfEntry, splitShares, tapSplit, toggleCustomSplit, toggleShare, typeShare, viewSplit, type SplitState } from '../src/domain/splitState.ts';

const group = { self_id: 'me', people: [{ id: 'marco', name: 'Marco' }, { id: 'sara', name: 'Sara' }] };
const text = (amount: number) => (amount / 100).toFixed(2).replace('.', ',');
const view = (state: SplitState, total: number | null = 1000) => viewSplit(group, state, total, 1);
const tap = (state: SplitState, ...people: string[]) => people.reduce((now, person) => tapSplit(now, view(now), person), state);
const amounts = (state: SplitState, total?: number | null) => splitShares(view(state, total)).shares?.map((s) => [s.person_id, s.amount_minor]);

test('Dividi senza toccare nulla: parti uguali tra tutti, pagato dal proprietario', () => {
  const now = view(evenSplit);
  assert.deepEqual([now.payer, now.mine, now.owes, now.custom], ['me', true, false, false]);
  assert.deepEqual(amounts(evenSplit), [['me', 334], ['marco', 333], ['sara', 333]]);
  assert.deepEqual(now.debts, [{ from: 'marco', to: 'me', amount_minor: 333 }, { from: 'sara', to: 'me', amount_minor: 333 }]);
});

test('Dividi: un altro paga, qualcuno è escluso, il proprietario può non partecipare', () => {
  const paid = tap(evenSplit, 'marco');
  assert.deepEqual([view(paid).payer, view(paid).mine, view(paid).owes], ['marco', false, true]);
  const without = tap(paid, 'sara', 'sara');
  assert.equal(view(without).payer, 'marco');
  assert.deepEqual(amounts(without), [['me', 500], ['marco', 500]]);
  // The owner neither pays nor has a part: no fund to choose.
  const out = tap(paid, 'me', 'me');
  assert.deepEqual([view(out).payer, view(out).mine, view(out).owes], ['marco', false, false]);
  assert.deepEqual(amounts(out), [['marco', 500], ['sara', 500]]);
});

test('importi diversi: partono dalle parti a schermo, la somma deve tornare', () => {
  const state = tap(evenSplit, 'sara', 'sara');
  const custom = toggleCustomSplit(state, view(state), text);
  assert.deepEqual(custom.typed, { me: '5,00', marco: '5,00', sara: '0,00' });
  assert.deepEqual(amounts(custom), [['me', 500], ['marco', 500]]);
  const short = { ...custom, typed: { ...custom.typed, me: '3' } };
  assert.equal(view(short).left, 200);
  assert.match(splitShares(view(short)).error!, /somma delle quote/);
  assert.match(splitShares(view({ ...custom, typed: { ...custom.typed, me: 'x' } })).error!, /Importo non valido/);
  // A tap moves only the payment; without a part, nothing to give back.
  const other = tapSplit({ ...custom, typed: { me: '', marco: '10', sara: '' } }, view(custom), 'marco');
  assert.deepEqual([view(other).payer, view(other).owes, view(other).left], ['marco', false, 0]);
  assert.deepEqual(toggleCustomSplit(custom, view(custom), text), state);
});

test('divisione impossibile: nessuno, importo troppo piccolo, importo ancora da scrivere', () => {
  const nobody: SplitState = { ...evenSplit, excluded: ['me', 'marco', 'sara'] };
  assert.match(splitShares(view(nobody)).error!, /almeno una persona/);
  assert.match(splitShares(view(evenSplit, 2)).error!, /troppo piccolo/);
  assert.deepEqual(splitShares(view(evenSplit, null)), { shares: [] });
  assert.deepEqual(viewSplit(group, evenSplit, 1000, 100).people.map((p) => p.amount), [400, 300, 300]);
});

test('spesa salvata: si riapre com’era; una persona uscita dal gruppo non conta', () => {
  const equal = splitOfEntry({ payer_id: 'marco', amount_minor: 1000, shares: [{ person_id: 'me', amount_minor: 500 }, { person_id: 'sara', amount_minor: 500 }] }, group, 1, text);
  assert.deepEqual([equal.typed, equal.excluded, equal.payer], [null, ['marco'], 'marco']);
  const custom = splitOfEntry({ payer_id: 'me', amount_minor: 1000, shares: [{ person_id: 'me', amount_minor: 100 }, { person_id: 'sara', amount_minor: 900 }] }, group, 1, text);
  assert.deepEqual(amounts(custom), [['me', 100], ['sara', 900]]);
  assert.equal(view({ ...evenSplit, payer: 'gone', excluded: ['gone'] }).payer, 'me');
});

test('bozza: divisione non valida ignorata', () => {
  const state: SplitState = { payer: 'marco', previous: 'me', excluded: ['sara'], typed: { me: '3' } };
  assert.deepEqual(parseSplitState(JSON.parse(JSON.stringify(state))), state);
  for (const bad of [null, [], {}, { ...state, payer: 3 }, { ...state, excluded: 'x' }, { ...state, excluded: [1] }, { ...state, typed: [] }, { ...state, typed: { me: 3 } }]) assert.equal(parseSplitState(bad), null);
});

test('anello: trascinare un confine sposta soldi solo tra i due vicini, a passi tondi, e si ferma sulle parti uguali', () => {
  const move = (state: SplitState, from: string, to: string, wanted: number, total = 1000) => moveShare(state, view(state, total), from, to, wanted, 1, text);
  assert.deepEqual([shareSnap(1000, 1), shareSnap(2480, 1), shareSnap(6000, 1), shareSnap(1, 1), shareSnap(150000, 100)], [5, 20, 50, 1, 1000]);
  const moved = move(evenSplit, 'me', 'marco', 452);
  assert.deepEqual(amounts(moved), [['me', 450], ['marco', 217], ['sara', 333]]);
  // Never so thin that it cannot be taken again; the whole always adds up.
  const thin = move(moved, 'me', 'marco', 9999);
  assert.deepEqual(amounts(thin), [['me', 617], ['marco', 50], ['sara', 333]]);
  assert.deepEqual(amounts(move(moved, 'me', 'marco', -50)), [['me', 50], ['marco', 617], ['sara', 333]]);
  // A part typed thinner than that stays as it is, or grows.
  const typed: SplitState = { ...evenSplit, typed: { me: '0,03', marco: '4,97', sara: '5,00' } };
  assert.deepEqual(amounts(move(typed, 'me', 'marco', 0)), [['me', 3], ['marco', 497], ['sara', 500]]);
  // Near the equal part it takes it exactly, and the split is equal again.
  assert.deepEqual(move(moved, 'me', 'marco', 331), { ...evenSplit, excluded: [] });
  // The first and the last are neighbours too; who is left out stays out.
  assert.deepEqual(amounts(move(toggleShare(evenSplit, view(evenSplit), 'marco'), 'sara', 'me', 700)), [['me', 300], ['sara', 700]]);
  assert.deepEqual(moveShare(evenSplit, view(evenSplit, null), 'me', 'marco', 5, 1, text), evenSplit);
});

test('schede: la spunta toglie o rimette una persona, mai l’ultima, e chi ha pagato non cambia', () => {
  const toggle = (state: SplitState, person: string) => toggleShare(state, view(state), person);
  const without = toggle(evenSplit, 'me');
  assert.deepEqual([view(without).payer, amounts(without)], ['me', [['marco', 500], ['sara', 500]]]);
  assert.deepEqual(amounts(toggle(without, 'me')), amounts(evenSplit));
  const one = toggle(without, 'sara');
  assert.deepEqual(amounts(one), [['marco', 1000]]);
  assert.equal(toggle(one, 'marco'), one);
  // From parts set by hand: equal ones among who is left.
  assert.deepEqual(amounts(toggle({ ...evenSplit, typed: { me: '1', marco: '2', sara: '7' } }, 'sara')), [['me', 500], ['marco', 500]]);
});

test('schede: scrivere una quota; in due l’altra segue, anche passando da vuoto', () => {
  const pair = toggleShare(evenSplit, view(evenSplit), 'sara');
  const type = (state: SplitState, person: string, value: string) => typeShare(state, view(state), person, value, text);
  const empty = type(pair, 'me', '');
  assert.deepEqual(empty.typed, { me: '', marco: '10,00', sara: '0,00' });
  assert.equal(leftOut(empty, view(empty).people[0]!), false);
  assert.equal(leftOut(empty, view(empty).people[2]!), true);
  const all = type(empty, 'me', '10');
  assert.deepEqual(all.typed, { me: '10', marco: '0,00', sara: '0,00' });
  assert.deepEqual(amounts(type(all, 'me', '3,50')), [['me', 350], ['marco', 650]]);
  // Not an amount yet, or too much: the other part waits.
  assert.equal(type(all, 'me', '3,').typed!.marco, '0,00');
  assert.equal(view(type(all, 'me', '12')).left, -200);
  // With three, nothing is guessed.
  assert.equal(view(type(evenSplit, 'me', '4')).left, -66);
});
