import { test } from 'node:test';
import assert from 'node:assert/strict';
import { proposedCategory, personalArchive, personalLines, readLines, withChosenFunds } from '../src/domain/roomLedger.ts';
import { sharedCash, sharedMerchants, sharedSpending, type SyncedSharedEntry } from '../src/domain/sharedExpense.ts';

const id = () => crypto.randomUUID();
const self = id(), other = id(), third = id(), fund = id();
const stamp = { revision: 1, created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
const group = { ...stamp, id: id(), name: 'Casa', self_id: self, people: [{ id: other, name: 'Emma' }, { id: third, name: 'Fernando' }] };
const dinner: SyncedSharedEntry = { ...stamp, id: id(), group_id: group.id, kind: 'expense', description: 'Cena',
  payer_id: self, amount_minor: 9000, date: '2026-12-27', category_id: null, fund_id: id(),
  shares: [self, other, third].map(person_id => ({ person_id, amount_minor: 3000 })) };

test('only my share and confirmed cash survive without the roster', () => {
  const unrelated = { ...dinner, id: id(), description: 'Private', payer_id: other, shares: [{ person_id: third, amount_minor: 9000 }] };
  const lines = readLines(personalLines(group, [dinner, unrelated], []));
  assert.equal(lines.length, 1);
  for (const value of [third, other, 'Private', 'Emma', dinner.fund_id!]) assert.ok(!JSON.stringify(lines).includes(value));
  assert.equal(sharedSpending(personalArchive(lines))[0]?.amount_minor, 3000);
  assert.deepEqual(sharedCash(personalArchive(lines)), []);
  const confirmed = lines.map(l => ({ ...l, entry: { ...l.entry, fund_id: fund } }));
  const again = personalLines(group, [dinner], confirmed);
  assert.equal(sharedCash(personalArchive(again))[0]?.amount_minor, -6000);
  assert.equal(again[0]?.entry.id, lines[0]?.entry.id);
  const changed = personalLines(group, [{ ...dinner, payer_id: other }], confirmed);
  assert.equal(changed[0]?.entry.amount_minor, 3000);
  assert.equal(changed[0]?.entry.fund_id, null);
  assert.throws(() => readLines([{ source: self, entry: {} }]));
});

test('the merchant reaches the personal copy, only for my expenses', () => {
  const lines = readLines(personalLines(group, [{ ...dinner, merchant: 'Da Mario' }, { ...dinner, id: id(), merchant: 'Altrove', payer_id: other, shares: [{ person_id: third, amount_minor: 9000 }] }], []));
  assert.deepEqual([...sharedMerchants(personalArchive(lines))], [[lines[0]!.entry.id, 'Da Mario']]);
  assert.ok(!JSON.stringify(lines).includes('Altrove'));
});

test('repayments received affect only confirmed cash', () => {
  const lines = personalLines(group, [{ ...dinner, kind: 'settlement', payer_id: other, shares: [{ person_id: self, amount_minor: 9000 }] }], []);
  assert.equal(lines[0]?.entry.fund_id, null);
  const archive = personalArchive(lines.map(l => ({ ...l, entry: { ...l.entry, fund_id: fund } })));
  assert.equal(sharedCash(archive)[0]?.amount_minor, 9000);
  assert.deepEqual(sharedSpending(archive), []);
});

test('reset counts only newly recorded entries, regardless of edits and civil dates', () => {
  const cutoff = Date.parse('2026-12-28T08:30:00Z');
  const before = { ...dinner, created_at: new Date(cutoff - 1).toISOString() };
  const after = { ...dinner, id: id(), date: '2026-12-01', created_at: new Date(cutoff + 1).toISOString() };
  const old = personalLines(group, [before], []).map(l => ({ ...l, entry: { ...l.entry, fund_id: fund } }));
  const edited = { ...before, updated_at: after.created_at, revision: 2 };
  const live = [edited, after];
  const lines = personalLines(group, live, old, cutoff);
  assert.deepEqual(lines.map(l => l.source), [after.id]);
  assert.deepEqual(sharedCash(personalArchive(lines)), []);
  assert.equal(sharedSpending(personalArchive(lines))[0]?.amount_minor, 3000);
  assert.equal(personalLines(group, live, []).length, 2);
});


test('a category suggestion matches translations, respects a personal choice and leaves unknown names unassigned', () => {
  const personal = [{ id: id(), label: 'Groceries', icon: null }, { id: id(), label: 'Casa', icon: null }];
  assert.equal(proposedCategory(personal, null, 'Alimentari'), personal[0]!.id);
  assert.equal(proposedCategory(personal, personal[1]!.id, 'Groceries'), personal[1]!.id);
  assert.equal(proposedCategory(personal, null, 'Fuori casa'), '');
  assert.equal(personal.length, 2);
});

test('moving an expense preserves personal IDs, cash and category even when the host changes', () => {
  const category = id();
  const prior = personalLines(group, [dinner], []).map(l => ({ ...l, entry: { ...l.entry, fund_id: fund, category_id: category } }));
  const next = { ...group, id: id(), people: [...group.people].reverse() };
  const migrated = personalLines(next, [{ ...dinner, group_id: next.id }], prior);
  assert.deepEqual(migrated, prior.map(l => ({ ...l, entry: { ...l.entry, group_id: next.id } })));
  assert.deepEqual(personalLines(next, [{ ...dinner, group_id: next.id }], prior, Date.parse(dinner.created_at)), []);
});

test('"Dividi" records fund and category together, and a choice of the fund alone keeps the category', () => {
  const category = id();
  const lines = withChosenFunds(personalLines(group, [dinner], []), new Map([[dinner.id, { revision: 1, fund_id: fund, category_id: category }]]));
  assert.equal(lines[0]?.entry.category_id, category);
  assert.equal(sharedSpending(personalArchive(lines))[0]?.category_id, category);
  assert.equal(sharedCash(personalArchive(lines))[0]?.fund_id, fund);
  const again = withChosenFunds(personalLines(group, [dinner], lines), new Map([[dinner.id, { revision: 1, fund_id: null }]]));
  assert.equal(again[0]?.entry.category_id, category);
  assert.equal(again[0]?.entry.fund_id, null);
});

test('the fund chosen in the editor lands on the saved revision only, and later snapshots keep it', () => {
  const chosen = new Map([[dinner.id, { revision: 1, fund_id: fund }]]);
  const lines = withChosenFunds(personalLines(group, [dinner], []), chosen);
  assert.equal(sharedCash(personalArchive(lines))[0]?.fund_id, fund);
  assert.equal(personalLines(group, [dinner], lines)[0]?.entry.fund_id, fund);
  // My edit changes the amount, which alone would ask for a new confirmation.
  const edited = { ...dinner, revision: 2, amount_minor: 6000, shares: dinner.shares.map(s => ({ ...s, amount_minor: 2000 })) };
  assert.equal(personalLines(group, [edited], lines)[0]?.entry.fund_id, null);
  assert.equal(withChosenFunds(personalLines(group, [edited], lines), new Map([[dinner.id, { revision: 2, fund_id: fund }]]))[0]?.entry.fund_id, fund);
  // Somebody else's later revision, or an older one, never takes the choice.
  assert.equal(withChosenFunds(personalLines(group, [edited], lines), chosen)[0]?.entry.fund_id, null);
  assert.equal(withChosenFunds(lines, new Map([[dinner.id, { revision: 1, fund_id: null }]]))[0]?.entry.fund_id, null);
});
