import { normalizeMerchantName, recencyWeights, suggestNames } from './merchant.ts';

// Suggestions for "Descrizione" (24 December, on request): the descriptions already written in the archive, most used and most
// recent first, with the weights and the matching of the merchants. Computed from the expenses, never stored.
export type RankedDescription = Readonly<{ id: string; name: string; lastUsed: string; score: number }>;

export const descriptionSuggestions = { minTyped: 2, max: 3 } as const;

// Comparison form: capitals and repeated spaces do not make another description.
const descriptionKey = (value: string) => normalizeMerchantName(value).toLowerCase();

// One entry per description, spelled as in its latest expense. A subscription counts as one use, on its first date.
export function rankDescriptions(expenses: readonly { description: string; expense_date: string }[], today: string): RankedDescription[] {
  const weightOf = recencyWeights(today);
  const found = new Map<string, { id: string; name: string; lastUsed: string; score: number }>();
  for (const e of expenses) {
    const id = descriptionKey(e.description);
    const weight = weightOf(e.expense_date);
    if (!id || Number.isNaN(weight)) continue;
    const entry = found.get(id);
    if (!entry) { found.set(id, { id, name: normalizeMerchantName(e.description), lastUsed: e.expense_date, score: weight }); continue; }
    entry.score += weight;
    if (e.expense_date > entry.lastUsed) { entry.lastUsed = e.expense_date; entry.name = normalizeMerchantName(e.description); }
  }
  return [...found.values()].sort((a, b) => b.score - a.score || b.lastUsed.localeCompare(a.lastUsed) || a.id.localeCompare(b.id));
}

export function suggestDescriptions(ranked: readonly RankedDescription[], typed: string): RankedDescription[] {
  const text = normalizeMerchantName(typed);
  return Array.from(text).length < descriptionSuggestions.minTyped ? [] : suggestNames(ranked, text, descriptionKey(text), descriptionSuggestions.max);
}
