import assert from 'node:assert/strict';
import { test } from 'node:test';
import { categoryUsage, defaultCategories, findCategoryByName, isCategoryIcon, isDefaultCategory, localizeDefaultCategories, missingDefaultCategories } from '../src/domain/category.ts';
import { translate } from '../src/i18n/translate.ts';
import { shouldSeedDefaultCategories } from '../src/features/workspace/seedDefaults.ts';

const part = { ready: true, count: 0, fromCache: false, pending: false };
const base = { online: true, error: null, categories: part, expenses: part };

test('categorie predefinite: undici nomi con le icone scelte, tutte valide', () => {
  assert.deepEqual(defaultCategories.map((c) => [c.label, c.icon]), [
    ['Alimentari', 'cart'], ['Casa', 'house'], ['Intrattenimento', 'popcorn'], ['Regali', 'gift'], ['Ristorazione', 'utensils'],
    ['Salute', 'heartpulse'], ['Servizi digitali', 'cloud'], ['Shopping', 'shirt'], ['Tecnologia', 'laptop'], ['Trasporti', 'train'],
    ['Videogame', 'gamepad']]);
  assert.ok(defaultCategories.every((c) => isCategoryIcon(c.icon)));
});

test('creazione automatica: solo con archivio vuoto confermato dal server, online e senza errori', () => {
  assert.equal(shouldSeedDefaultCategories(base), true);
  assert.equal(shouldSeedDefaultCategories({ ...base, online: false }), false);
  assert.equal(shouldSeedDefaultCategories({ ...base, error: 'x' }), false);
  for (const key of ['categories', 'expenses'] as const) {
    assert.equal(shouldSeedDefaultCategories({ ...base, [key]: { ...part, ready: false } }), false);
    assert.equal(shouldSeedDefaultCategories({ ...base, [key]: { ...part, fromCache: true } }), false);
    assert.equal(shouldSeedDefaultCategories({ ...base, [key]: { ...part, pending: true } }), false);
    assert.equal(shouldSeedDefaultCategories({ ...base, [key]: { ...part, count: 1 } }), false);
  }
});

test('ripristina le categorie predefinite: solo quelle che mancano per nome, nella lingua corrente', () => {
  const same = (label: string) => label;
  assert.equal(missingDefaultCategories([], same).length, 11);
  // Case and spaces ignored, like the unique names; other categories never count nor change.
  assert.deepEqual(missingDefaultCategories([{ label: ' alimentari ' }, { label: 'TRASPORTI' }, { label: 'casa' }, { label: 'Animali' }], same).map((c) => c.label),
    ['Intrattenimento', 'Regali', 'Ristorazione', 'Salute', 'Servizi digitali', 'Shopping', 'Tecnologia', 'Videogame']);
  assert.deepEqual(missingDefaultCategories(defaultCategories, same), []);
  const english: Record<string, string> = { Alimentari: 'Groceries', Intrattenimento: 'Entertainment', Shopping: 'Shopping', Tecnologia: 'Technology', Trasporti: 'Transport' };
  assert.deepEqual(missingDefaultCategories([{ label: 'Groceries' }], (label) => english[label] ?? label).filter((c) => Object.values(english).includes(c.label)).map((c) => [c.label, c.icon]),
    [['Entertainment', 'popcorn'], ['Shopping', 'shirt'], ['Technology', 'laptop'], ['Transport', 'train']]);
});

test('categoria in uso: spese e abbonamenti contati per categoria, senza categoria ignorate', () => {
  const usage = categoryUsage([
    { category_id: 'a', recurrence: null }, { category_id: 'a', recurrence: null }, { category_id: 'a', recurrence: 'monthly' },
    { category_id: 'b', recurrence: 'yearly' }, { category_id: null, recurrence: null },
  ]);
  assert.deepEqual(usage.get('a'), { expenses: 2, subscriptions: 1 });
  assert.deepEqual(usage.get('b'), { expenses: 0, subscriptions: 1 });
  assert.equal(usage.get('c'), undefined);
  assert.equal(usage.size, 2);
});

test('categorie predefinite riconosciute per nome, in italiano e in inglese', () => {
  for (const name of [' alimentari ', 'GROCERIES', 'Trasporti']) assert.equal(isDefaultCategory(name), true);
  assert.equal(isDefaultCategory('Animali'), false);
  // The English names are the ones of the interface.
  for (const category of defaultCategories) assert.equal(category.en, translate('en', category.label));
});

test('categorie predefinite: il nome mostrato segue la lingua, quelle proprie restano', () => {
  const it = (label: string) => translate('it', label);
  const en = (label: string) => translate('en', label);
  const category = (id: string, label: string) => ({ id, label, icon: null });
  const names = (labels: string[], t: typeof it) => localizeDefaultCategories(labels.map((label) => category(label, label)), t).map((c) => c.label);
  assert.deepEqual(names(['Alimentari', 'Casa', 'Animali'], en), ['Groceries', 'Home', 'Animali']);
  assert.deepEqual(names(['Groceries', 'Home', 'Animali'], it), ['Alimentari', 'Casa', 'Animali']);
  // Already in the current language: as it was written.
  assert.deepEqual(names(['casa'], it), ['casa']);
  // Both names of one default: never two categories with the same name.
  assert.deepEqual(names(['Casa', 'Home', 'Regali'], en), ['Casa', 'Home', 'Gifts']);
  // The ID stays, and the source is not changed.
  const saved = [category('a', 'Casa')];
  assert.equal(localizeDefaultCategories(saved, en)[0]!.id, 'a');
  assert.equal(saved[0]!.label, 'Casa');
});

test('categorie predefinite: nessun doppione nell’altra lingua, e trovate per nome in entrambe', () => {
  assert.deepEqual(missingDefaultCategories(defaultCategories, (label) => translate('en', label)), []);
  const saved = [{ id: 'a', label: 'Casa' }, { id: 'b', label: 'Animali' }];
  assert.equal(findCategoryByName(saved, 'home')?.id, 'a');
  assert.equal(findCategoryByName(saved, ' CASA ')?.id, 'a');
  assert.equal(findCategoryByName([...saved, { id: 'c', label: 'Home' }], 'Home')?.id, 'c');
  assert.equal(findCategoryByName(saved, 'Regali'), undefined);
  assert.equal(findCategoryByName(saved, ''), undefined);
});
