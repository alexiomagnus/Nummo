import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newDraft } from '../src/domain/expense.ts';
import { expenseDraftKey, parseExpenseDraft, readExpenseDraft, sameDraft, writeExpenseDraft, type SavedDraft } from '../src/services/expenseDraft.ts';

function memory() {
  const values = new Map<string, string>();
  return { values, getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); }, removeItem: (key: string) => { values.delete(key); } };
}
const saved: SavedDraft = { draft: { ...newDraft(), amount: '12,5', description: 'Pane', date: '2026-12-10', merchant: 'Forno' },
  scanned: { merchant: 'Forno', total_minor: 1250, date: '2026-12-10', items: ['Pane'], discount_minor: null, provider: 'openai' }, templateId: 't1', templateFill: { amount: '12,5' } };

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
  // A receipt that cannot be read is left out: the fields stay.
  assert.deepEqual(parseExpenseDraft(JSON.stringify({ ...saved, scanned: { provider: 'x' } })), { ...saved, scanned: null });
});

test('bozza di Nuova spesa: archiviazione negata, nessun errore', () => {
  const denied = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() { throw new Error('denied'); } };
  assert.equal(readExpenseDraft('local', denied), null);
  assert.doesNotThrow(() => writeExpenseDraft('local', saved, denied));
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
  const base = { draft, scanned: null, templateId: '', templateFill: {} };
  assert.equal(parseExpenseDraft(JSON.stringify({ ...base, split: 'g1' }))?.split, 'g1');
  for (const split of ['', 3, null, 'x'.repeat(1001)]) assert.equal(parseExpenseDraft(JSON.stringify({ ...base, split }))?.split, undefined);
});
