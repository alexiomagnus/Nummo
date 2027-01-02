import assert from 'node:assert/strict';
import test from 'node:test';
import { evenSplit, parseSplitState, splitOfEntry, splitShares, tapSplit, toggleCustomSplit, viewSplit, type SplitState } from '../src/domain/splitState.ts';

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
