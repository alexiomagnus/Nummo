import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blockLabelColors } from '../src/features/dashboard/blockLabels.ts';
import { blockLayout } from '../src/features/dashboard/categoryPresentation.ts';
import { breakdown, expandOccurrences, type ExpenseEntry } from '../src/domain/history.ts';

test('blocchi: caso Alimentari 5%, area proporzionale su mobile e desktop', () => {
  const categories = [{ id: 'main', label: 'Casa', icon: null }, { id: 'food', label: 'Alimentari', icon: null }];
  const entries: ExpenseEntry[] = categories.map((category, index) => ({ id: category.id, amount_minor: index ? 500 : 9500,
    description: category.label, category_id: category.id, expense_date: '2026-11-08', recurrence: null, created_at: '2026-11-08T10:00:00Z' }));
  const source = breakdown(expandOccurrences(entries, '2026-11-08'), categories, 'month', '2026-11-08');
  for (const width of [280, 320, 412, 768, 1200]) {
    const layout = blockLayout(source.series, width);
    const food = layout.tiles.find((tile) => tile.item.key === 'food')!;
    assert.ok(Math.abs(food.w * food.h / (width * layout.height) - 0.05) < 1e-9);
    assert.equal(source.total, 10000);
  }
});

test('blocchi: testo bianco nel tema scuro, colore onSurface nel tema chiaro', () => {
  assert.equal(blockLabelColors(true, '#DEE4DD').ink, '#FFFFFF');
  assert.equal(blockLabelColors(false, '#171D19').ink, '#171D19');
  assert.equal(blockLabelColors(false, '#211A14').ink, '#211A14');
});
