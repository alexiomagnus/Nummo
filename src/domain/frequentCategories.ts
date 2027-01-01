import { recencyWeights } from './merchant.ts';

// The categories shown at once in Nuova spesa on wide windows: the `limit` most used, with the weights of the merchants (recent uses count
// more). Returned in the order of the archive, so that a tile keeps its place while the uses change. Computed from the expenses, never stored.
export function frequentCategories(categories: readonly { id: string }[], expenses: readonly { category_id: string | null; expense_date: string }[], today: string, limit: number): string[] {
  const ids = categories.map(({ id }) => id);
  if (ids.length <= limit) return ids;
  const weightOf = recencyWeights(today);
  const scores = new Map(ids.map((id) => [id, 0]));
  for (const { category_id, expense_date } of expenses) {
    const score = category_id === null ? undefined : scores.get(category_id), weight = weightOf(expense_date);
    if (score !== undefined && !Number.isNaN(weight)) scores.set(category_id!, score + weight);
  }
  const shown = new Set([...ids].sort((a, b) => scores.get(b)! - scores.get(a)!).slice(0, limit));
  return ids.filter((id) => shown.has(id));
}

// A choice made among all the others is shown too, in the place of the last one.
export const withChosen = (shown: readonly string[], chosen: string): readonly string[] =>
  !chosen || shown.includes(chosen) ? shown : [...shown.slice(0, -1), chosen];
