import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rankDescriptions, suggestDescriptions } from '../src/domain/description.ts';

const today = '2026-12-24';
const use = (description: string, expense_date: string) => ({ description, expense_date });

test('descrizioni: una voce per testo, con la grafia più recente, prima le più usate e recenti', () => {
  const ranked = rankDescriptions([use('Spesa', '2026-12-01'), use(' spesa ', '2026-12-20'), use('Spazzolino', '2026-12-23'), use('Spettacolo', '2025-01-01'),
    use('Spettacolo', '2025-01-02'), use('   ', '2026-12-01'), use('Data errata', '2026-13-40')], today);
  assert.deepEqual(ranked.map((d) => d.name), ['spesa', 'Spazzolino', 'Spettacolo']);
});

test('descrizioni: proposte da due caratteri, al massimo tre, senza accenti e mai quella già scritta', () => {
  const ranked = rankDescriptions([use('Caffè al bar', '2026-12-20'), use('Cena', '2026-12-19'), use('Cena fuori', '2026-12-18'), use('Cena di Natale', '2026-12-17'),
    use('Cena sushi', '2026-12-16')], today);
  const names = (typed: string) => suggestDescriptions(ranked, typed).map((d) => d.name);
  assert.deepEqual(names('c'), []);
  assert.deepEqual(names('ce'), ['Cena', 'Cena fuori', 'Cena di Natale']);
  assert.deepEqual(names(' CENA '), ['Cena fuori', 'Cena di Natale', 'Cena sushi']);
  assert.deepEqual(names('caffe'), ['Caffè al bar']);
  assert.deepEqual(names('bar'), ['Caffè al bar']);
  assert.deepEqual(names('Libro'), []);
});
