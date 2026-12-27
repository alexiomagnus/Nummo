// Shapes exchanged across trust boundaries (browser storage, Firestore, backups) and their
// runtime checks. TypeScript types alone do not validate untrusted data.
import { isValidDate, normalizeDescription, type ExpenseData, type ExpenseRequest } from './expense.ts';
import { parseSkippedPayments } from './skippedPayments.ts';
import { expensePolicy, listPolicy, civilToday } from './policy.ts';
import { validFirstPayment } from './trial.ts';
import { parsePriceChanges } from './pricing.ts';
import { isRecurrence, parseCalendarChanges } from './recurrence.ts';
import { parseStatusChanges } from './subscription.ts';
import { isMerchantId } from './merchant.ts';
import { isCurrency } from './currency.ts';
import { parseOriginal } from './exchange.ts';

export type ExpenseRecord = Readonly<ExpenseData & { id: string; created_at: string }>;
export type Receipt = Readonly<{ expense_id: string; created_at: string }>;

const requestKeys = [
  'expense_id', 'amount_minor', 'currency', 'description', 'category_id', 'expense_date',
  'recurrence', 'price_changes', 'status_changes', 'fund_id', 'list_id', 'list_items', 'source', 'schema_version',
] as const;
// Optional on a request, like first_payment_date.
const optionalRequestKeys = ['first_payment_date', 'calendar_changes', 'skipped_payments', 'merchant_id', 'trip_id', 'original'] as const;

// A product name of a shopping list: one line, normalised like a description, 1..60 characters.
export function isListItemName(value: unknown): value is string {
  return typeof value === 'string' && value !== '' && normalizeDescription(value) === value && Array.from(value).length <= listPolicy.maxItemLength;
}
function parseListItems(value: unknown): string[] | null {
  if (value === undefined) return [];
  return Array.isArray(value) && value.length <= listPolicy.maxItems && value.every(isListItemName) ? [...value] : null;
}

// Field comparison that also handles the price schedule (an array of objects).
export function sameFieldValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  const keys = Object.keys(x);
  return Array.isArray(a) === Array.isArray(b) && keys.length === Object.keys(y).length && keys.every((k) => sameFieldValue(x[k], y[k]));
}

// Canonical lowercase UUID as produced by crypto.randomUUID().
export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value);
}

// "YYYY-MM-DDTHH:MM:SS(.sss)Z" naming a real instant: the same answer as a round trip through Date.parse and toISOString
// (tests/dateValidation.test.ts), checked without building a Date (every read of the archive validates each record's times).
export function isUtcTimestamp(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)) return false;
  return isValidDate(value.slice(0, 10)) && Number(value.slice(11, 13)) <= 23 && Number(value.slice(14, 16)) <= 59 && Number(value.slice(17, 19)) <= 59;
}

function asObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function readData(v: Record<string, unknown>): ExpenseData | null {
  const amount = v.amount_minor;
  const description = v.description;
  const valid = typeof amount === 'number' && Number.isSafeInteger(amount) && amount > 0
    && amount <= expensePolicy.maxAmountMinor
    && isCurrency(v.currency)
    && typeof description === 'string' && description !== ''
    && normalizeDescription(description) === description
    && Array.from(description).length <= expensePolicy.maxDescriptionLength
    && (v.category_id === null || (typeof v.category_id === 'string' && v.category_id !== ''))
    && typeof v.expense_date === 'string' && isValidDate(v.expense_date) && v.expense_date >= expensePolicy.minDate
    && (v.recurrence === null || isRecurrence(v.recurrence))
    // Absent on records saved before funds existed (= no fund).
    && (v.fund_id === undefined || v.fund_id === null || (typeof v.fund_id === 'string' && v.fund_id !== ''))
    // Absent on records saved before shopping lists existed (= not from a list). Only one-off expenses come from a list.
    && (v.list_id === undefined || v.list_id === null || (typeof v.list_id === 'string' && v.list_id !== '' && v.recurrence === null))
    // Absent on records saved before merchants existed (= no merchant).
    && (v.merchant_id === undefined || v.merchant_id === null || isMerchantId(v.merchant_id))
    // Absent on records saved before trips existed (= no trip). Only one-off expenses belong to one.
    && (v.trip_id === undefined || v.trip_id === null || (isUuid(v.trip_id) && v.recurrence === null))
    && v.source === 'web_app' && (v.schema_version === 1 ? v.first_payment_date === undefined && v.calendar_changes === undefined
      : v.schema_version === 2 ? v.recurrence !== null && v.calendar_changes === undefined && validFirstPayment(v.expense_date as string, v.first_payment_date)
        // Schema 3 (frequency switches): a trial is optional, like on any series.
        : v.schema_version === 3 && v.recurrence !== null && (v.first_payment_date === undefined || validFirstPayment(v.expense_date as string, v.first_payment_date)));
  const price_changes = parsePriceChanges(v.price_changes);
  const status_changes = parseStatusChanges(v.status_changes);
  const list_items = parseListItems(v.list_items);
  const skipped_payments = parseSkippedPayments(v.skipped_payments);
  // Paid in another currency than the archive's (one-off only); absent = paid in the archive's.
  const original = parseOriginal(v.original);
  if (original === null || (original && (v.recurrence !== null || original.currency === v.currency))) return null;
  const calendar = valid ? parseCalendarChanges(v.calendar_changes, (typeof v.first_payment_date === 'string' ? v.first_payment_date : v.expense_date) as string, v.recurrence as ExpenseData['recurrence']) : null;
  if (!valid || !calendar || !price_changes || !status_changes || !list_items || !skipped_payments
    || (v.recurrence === null && (status_changes.length > 0 || skipped_payments.length > 0))) return null;
  const list_id = (v.list_id as string | null | undefined) ?? null;
  if (list_id === null && list_items.length > 0) return null;
  return {
    amount_minor: amount, currency: v.currency as ExpenseData['currency'], description, category_id: v.category_id as string | null,
    expense_date: v.expense_date as string, recurrence: v.recurrence as ExpenseData['recurrence'], price_changes, status_changes,
    fund_id: (v.fund_id as string | null | undefined) ?? null, list_id, list_items, source: 'web_app', schema_version: v.schema_version as 1 | 2 | 3,
    ...(typeof v.first_payment_date === 'string' ? { first_payment_date: v.first_payment_date } : {}),
    ...(calendar.length ? { calendar_changes: calendar } : {}),
    ...(skipped_payments.length ? { skipped_payments } : {}),
    // Present only when the expense has a merchant (absent and null are the same: none).
    ...(typeof v.merchant_id === 'string' ? { merchant_id: v.merchant_id } : {}),
    ...(typeof v.trip_id === 'string' ? { trip_id: v.trip_id } : {}), ...(original ? { original } : {}),
  };
}

// A saved expense, from this browser's old archive, Firestore or a backup.
export function parseExpenseRecord(value: unknown): ExpenseRecord | null {
  const v = asObject(value);
  if (!v || typeof v.id !== 'string' || v.id === '' || typeof v.created_at !== 'string'
    || !Number.isFinite(Date.parse(v.created_at))) return null;
  const data = readData(v);
  return data && { ...data, id: v.id, created_at: v.created_at };
}

// Final client check before a Firestore write: exact fields, no future expense/status dates; only trial billing may be future.
// `today` is the last date accepted: the device's own, or `latestCivilDate` for data saved elsewhere (a backup).
export function parseExpenseRequest(value: unknown, now: Date, today = civilToday(now)): ExpenseRequest | null {
  const v = asObject(value);
  if (!v || Object.keys(v).length !== requestKeys.length + optionalRequestKeys.filter((key) => key in v).length || !requestKeys.every((key) => key in v)) return null;
  if (!isUuid(v.expense_id) || (v.category_id !== null && !isUuid(v.category_id)) || (v.fund_id !== null && !isUuid(v.fund_id))
    || (v.list_id !== null && !isUuid(v.list_id))) return null;
  const data = readData(v);
  if (!data || data.expense_date > today || data.status_changes.some((change) => change.date > today)) return null;
  return { ...data, expense_id: v.expense_id };
}
