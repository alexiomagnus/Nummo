import { categoryNameError, isCategoryIcon, normalizeCategoryName, type Category } from './category.ts';
import { isUtcTimestamp, isUuid, parseExpenseRecord, type ExpenseRecord } from './contract.ts';
import { parseExpenseRequest } from './contract.ts';
import { latestCivilDate } from './policy.ts';
import { parseBudgets, parseFund, parseMovement, type BudgetChange, type Fund, type Movement } from './funds.ts';
import { parseListItem, parseShoppingList, type ListItem, type ShoppingList } from './shoppingList.ts';
import { parseTemplate, type TemplateRecord } from './template.ts';
export type SyncedExpense = ExpenseRecord & { revision: number; updated_at: string };
export type SyncedCategory = Category & { revision: number; updated_at: string; name_key: string };
export function categoryNameKey(label: string): string {
  return 'n-' + normalizeCategoryName(label).toLowerCase().replaceAll('%', '%25').replaceAll('/', '%2F');
}
export function parseSyncedExpense(value: unknown): SyncedExpense | null {
  const v = value as Partial<SyncedExpense> | null;
  const record = parseExpenseRecord(value);
  if (!v || !record || !isUuid(record.id) || !isUtcTimestamp(record.created_at)
    || !isUtcTimestamp(v.updated_at) || !Number.isSafeInteger(v.revision) || v.revision! < 1
    || (record.category_id !== null && !isUuid(record.category_id)) || (record.fund_id !== null && !isUuid(record.fund_id))
    || (record.list_id !== null && !isUuid(record.list_id))) return null;
  return { ...record, revision: v.revision!, updated_at: v.updated_at };
}
export function parseSyncedCategory(value: unknown): SyncedCategory | null {
  const v = value as Partial<SyncedCategory> | null;
  if (!v || !isUuid(v.id) || typeof v.label !== 'string' || categoryNameError(v.label, [])
    || normalizeCategoryName(v.label) !== v.label || (v.icon !== null && !isCategoryIcon(v.icon))
    || v.name_key !== categoryNameKey(v.label) || !isUtcTimestamp(v.updated_at)
    || !Number.isSafeInteger(v.revision) || v.revision! < 1) return null;
  return v as SyncedCategory;
}
export function validateImportedExpense(record: ExpenseRecord): void {
  const { id, created_at, ...data } = record;
  if (!isUtcTimestamp(created_at) || !parseExpenseRequest({ ...data, expense_id: id }, new Date(), latestCivilDate())) throw new Error('Spesa da importare non valida.');
}

// Funds: schedules arrive as compact strings (decoded by the store before this check). Movements have no revision: a change compares the whole record.
export type SyncedFund = Fund & { revision: number; updated_at: string };
export type SyncedMovement = Movement;
export function parseSyncedFund(value: unknown): SyncedFund | null {
  const v = value as Partial<SyncedFund> | null;
  const fund = parseFund(value);
  if (!v || !fund || !isUtcTimestamp(fund.created_at) || !isUtcTimestamp(v.updated_at)
    || !Number.isSafeInteger(v.revision) || v.revision! < 1) return null;
  return { ...fund, revision: v.revision!, updated_at: v.updated_at };
}
export function parseSyncedMovement(value: unknown): SyncedMovement | null {
  const movement = parseMovement(value);
  return movement && isUtcTimestamp(movement.created_at) ? movement : null;
}

// Shopping lists: last write wins (no revision), items are separate documents. See shoppingList.ts.
export type SyncedList = ShoppingList & { updated_at: string };
export type SyncedListItem = ListItem;
export function parseSyncedList(value: unknown): SyncedList | null {
  const v = value as Partial<SyncedList> | null;
  const list = parseShoppingList(value);
  if (!v || !list || !isUtcTimestamp(list.created_at) || !isUtcTimestamp(v.updated_at)) return null;
  return { ...list, updated_at: v.updated_at };
}
export const parseSyncedListItem = (value: unknown): SyncedListItem | null => parseListItem(value);

// General monthly budget (issue #7): one document; the store decodes its compact `budgets` string into the array first.
export type SyncedBudget = Readonly<{ budgets: BudgetChange[]; revision: number; updated_at: string }>;
export function parseSyncedBudget(value: unknown): SyncedBudget | null {
  const v = value as { budgets?: unknown; revision?: unknown; updated_at?: unknown } | null;
  const budgets = v ? parseBudgets(v.budgets) : null;
  if (!v || !budgets || !isUtcTimestamp(v.updated_at) || !Number.isSafeInteger(v.revision) || (v.revision as number) < 1) return null;
  return { budgets, revision: v.revision as number, updated_at: v.updated_at };
}

// Templates of "Nuova spesa": queued writes merge by field, like lists. See template.ts.
export type SyncedTemplate = TemplateRecord & { updated_at: string };
export function parseSyncedTemplate(value: unknown): SyncedTemplate | null {
  const v = value as { updated_at?: unknown } | null;
  const template = parseTemplate(value);
  if (!v || !template || !isUtcTimestamp(v.updated_at)) return null;
  return { ...template, updated_at: v.updated_at };
}
