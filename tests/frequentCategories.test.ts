import assert from 'node:assert/strict';
import { test } from 'node:test';
import { frequentCategories, withChosen } from '../src/domain/frequentCategories.ts';

const categories = ['a', 'b', 'c', 'd'].map((id) => ({ id }));
const use = (category_id: string | null, expense_date: string) => ({ category_id, expense_date });

test('categorie frequenti: le più usate, nell’ordine dell’archivio', () => {
  const expenses = [use('d', '2027-01-01'), use('d', '2026-12-30'), use('b', '2026-12-31'), use(null, '2027-01-01'), use('tolta', '2027-01-01')];
  assert.deepEqual(frequentCategories(categories, expenses, '2027-01-01', 2), ['b', 'd']);
  // Many uses long ago count less than a recent one; an invalid date counts nothing.
  assert.deepEqual(frequentCategories(categories, [...Array.from({ length: 5 }, () => use('a', '2023-01-01')), use('c', '2027-01-01'), use('b', 'x')], '2027-01-01', 1), ['c']);
});

test('categorie frequenti: senza usi le prime, e tutte quando sono poche', () => {
  assert.deepEqual(frequentCategories(categories, [], '2027-01-01', 2), ['a', 'b']);
  assert.deepEqual(frequentCategories(categories, [use('d', '2027-01-01')], '2027-01-01', 6), ['a', 'b', 'c', 'd']);
});

test('una scelta fuori da quelle mostrate prende il posto dell’ultima', () => {
  assert.deepEqual(withChosen(['a', 'b'], 'd'), ['a', 'd']);
  assert.deepEqual(withChosen(['a', 'b'], 'b'), ['a', 'b']);
  assert.deepEqual(withChosen(['a', 'b'], ''), ['a', 'b']);
});
