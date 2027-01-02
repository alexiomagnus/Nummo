import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newDraft } from '../src/domain/expense.ts';
import { expenseDraftKey, parseExpenseDraft, readExpenseDraft, sameDraft, writeExpenseDraft, type SavedDraft } from '../src/services/expenseDraft.ts';

function memory() {
  const values = new Map<string, string>();
  return { values, getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); }, removeItem: (key: string) => { values.delete(key); } };
}
const saved: SavedDraft = { draft: { ...newDraft(), amount: '12,5', description: 'Pane', date: '2026-12-10', merchant: 'Forno' },
  templateId: 't1', templateFill: { amount: '12,5' } };

test('bozza di Nuova spesa: torna com’era, separata per archivio', () => {
  const storage = memory();
  writeExpenseDraft('local', saved, storage);
  assert.deepEqual(readExpenseDraft('local', storage), saved);
  assert.equal(readExpenseDraft('uid-1', storage), null);
  writeExpenseDraft('local', null, storage);
  assert.equal(storage.values.size, 0);
});

test('bozza di Nuova spesa: un modulo vuoto non lascia nulla sul dispositivo', () => {
  const storage = memory();
  writeExpenseDraft('local', saved, storage);
  writeExpenseDraft('local', { ...saved, draft: newDraft() }, storage);
  assert.equal(storage.getItem(expenseDraftKey('local')), null);
});

test('bozza di Nuova spesa: un valore danneggiato non riempie il modulo', () => {
  const broken = (patch: object) => JSON.stringify({ ...saved, draft: { ...saved.draft, ...patch } });
  for (const raw of [null, '', '{', '[]', '{}', '{"draft":null}', broken({ amount: 12 }), broken({ repeat: 'true' }), broken({ date: '2026-02-31' }), broken({ recurrence: 'daily' }), broken({ description: 'x'.repeat(1001) })])
    assert.equal(parseExpenseDraft(raw), null, String(raw).slice(0, 80));
  // Older versions also kept the scanned receipt here.
  assert.deepEqual(parseExpenseDraft(JSON.stringify({ ...saved, scanned: { provider: 'x' } })), saved, 'campo delle versioni precedenti ignorato');
});

test('bozza di Nuova spesa: archiviazione negata, nessun errore', () => {
  const denied = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() { throw new Error('denied'); } };
  assert.equal(readExpenseDraft('local', denied), null);
  assert.doesNotThrow(() => writeExpenseDraft('local', saved, denied));
});

test('bozza di Nuova spesa: conserva l’ID della spesa futura, ignorato se non è un UUID', () => {
  const storage = memory();
  const expenseId = '7d2f0c1e-3b5a-4c6d-8e9f-0a1b2c3d4e5f';
  writeExpenseDraft('local', { ...saved, expenseId }, storage);
  assert.equal(readExpenseDraft('local', storage)?.expenseId, expenseId);
  for (const bad of ['', 'x', 3, null]) assert.deepEqual(parseExpenseDraft(JSON.stringify({ ...saved, expenseId: bad })), saved);
});

test('modifica spesa: cambiata solo se un campo è diverso da come si è aperta', () => {
  const { merchant: _none, ...older } = newDraft();
  assert.equal(sameDraft(older, newDraft()), true);
  assert.equal(sameDraft(saved.draft, { ...saved.draft }), true);
  assert.equal(sameDraft(saved.draft, { ...saved.draft, amount: '12,50' }), false);
  assert.equal(sameDraft(saved.draft, { ...saved.draft, repeat: true }), false);
});

test('bozza: conserva il gruppo di "Dividi", ignora valori non validi', () => {
  const draft = { ...newDraft(), amount: '10' };
  const base = { draft, templateId: '', templateFill: {} };
  assert.equal(parseExpenseDraft(JSON.stringify({ ...base, split: 'g1' }))?.split, 'g1');
  for (const split of ['', 3, null, 'x'.repeat(1001)]) assert.equal(parseExpenseDraft(JSON.stringify({ ...base, split }))?.split, undefined);
  const parts = { payer: 'p1', previous: null, excluded: ['p2'], typed: null };
  assert.deepEqual(parseExpenseDraft(JSON.stringify({ ...base, split: 'g1', parts }))?.parts, parts);
  assert.equal(parseExpenseDraft(JSON.stringify({ ...base, parts }))?.parts, undefined, 'senza gruppo non vale');
  assert.equal(parseExpenseDraft(JSON.stringify({ ...base, split: 'g1', parts: { payer: 3 } }))?.parts, undefined);
});

test('bozza di Nuova spesa: conserva viaggio, valuta scelta e cambio; dati non validi ignorati', () => {
  const storage = memory();
  const trip = { id: '7d2f0c1e-3b5a-4c6d-8e9f-0a1b2c3d4e5f', home: true, rate: '1.2' };
  writeExpenseDraft('local', { ...saved, trip }, storage);
  assert.deepEqual(readExpenseDraft('local', storage), { ...saved, trip });
  assert.deepEqual(parseExpenseDraft(JSON.stringify({ ...saved, trip: { id: trip.id, home: 'yes', rate: '1,2' } }))?.trip, { id: trip.id });
  assert.equal(parseExpenseDraft(JSON.stringify({ ...saved, trip: { id: 'x' } }))?.trip, undefined);
});
