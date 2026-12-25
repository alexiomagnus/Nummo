// The informational tips of the app (`TipNote`). The IDs are saved with the preferences: never rename or reuse one.
export const tipIds = ['funds.income-split', 'categories.chart-limit', 'expenses.threshold', 'lists.types', 'backup.regular'] as const;
export type TipId = (typeof tipIds)[number];

// Untrusted input, like every preference: unknown and repeated IDs are dropped.
export const parseDismissedTips = (value: unknown): TipId[] =>
  Array.isArray(value) ? tipIds.filter((id) => value.includes(id)) : [];

// "Mostra suggerimenti" (`show`) hides them all without touching the list of those closed one by one.
export const tipVisible = (show: boolean, dismissed: readonly TipId[], id: TipId): boolean => show && !dismissed.includes(id);
