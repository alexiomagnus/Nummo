// The unsaved "Nuova spesa" form, kept on this device per archive (`local` or the UID) so that it survives Android closing the app
// in the background (audit of 24 December). localStorage, not sessionStorage: a WebView started again has a new session.
// Never data: not in the archive, in backups or on the server. It goes away with "Salva" (before sending), once emptied, and when the
// account signs out. The browser writes localStorage to disk with a delay, after the expense itself: closed abruptly right after a save, the
// app finds the draft again. So the draft carries the ID its expense will have, and the form drops it when that expense exists (27 December).
import { isUuid } from '../domain/contract.ts';
import { isRate } from '../domain/exchange.ts';
import { newDraft, type ExpenseDraft } from '../domain/expense.ts';
import { isValidDate } from '../domain/policy.ts';
import { isRecurrence } from '../domain/recurrence.ts';
import { parseSplitState, type SplitState } from '../domain/splitState.ts';
import type { TemplateFill } from '../domain/template.ts';

// `templateId` and `templateFill`: the template it came from; `split`: the group of
// "Dividi", so that a form brought back is never saved whole by mistake, and `parts`, who paid and how it is split when not in the plain way; `trip`: the trip, or none, with the currency and the rate of the amount written.
export type SavedDraft = Readonly<{ expenseId?: string; draft: ExpenseDraft; templateId: string; templateFill: TemplateFill; split?: string; parts?: SplitState; trip?: DraftTrip }>;
// `home`: the amount is in the archive's currency. `rate`: changed for this expense alone.
export type DraftTrip = Readonly<{ id: string; home?: boolean; rate?: string }>;
type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem' | 'removeItem'>;
export const expenseDraftKey = (scope: string) => `nummo.expenseDraft.v1.${scope}`;

const fields = Object.keys(newDraft()) as (keyof ExpenseDraft)[];
const maxText = 1000;

export const sameDraft = (a: ExpenseDraft, b: ExpenseDraft): boolean => fields.every((field) => (a[field] ?? '') === (b[field] ?? ''));
export const isEmptyDraft = (draft: ExpenseDraft): boolean => sameDraft(draft, newDraft());

const object = (value: unknown) => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;

// Untrusted input: anything unexpected gives no draft at all, never a half-filled form.
export function parseExpenseDraft(raw: string | null): SavedDraft | null {
  if (!raw) return null;
  let saved: Record<string, unknown> | null;
  try { saved = object(JSON.parse(raw)); } catch { return null; }
  const stored = object(saved?.draft);
  if (!saved || !stored) return null;
  const empty = newDraft() as Record<string, unknown>;
  const valid = fields.every((field) => typeof stored[field] === typeof empty[field] && (typeof stored[field] !== 'string' || (stored[field] as string).length <= maxText));
  if (!valid) return null;
  const draft = Object.fromEntries(fields.map((field) => [field, stored[field]])) as ExpenseDraft;
  if ((draft.recurrence !== '' && !isRecurrence(draft.recurrence)) || [draft.date, draft.firstPaymentDate].some((date) => date !== '' && !isValidDate(date)) || isEmptyDraft(draft)) return null;
  const fill = object(saved.templateFill) ?? {};
  const trip = object(saved.trip);
  const split = typeof saved.split === 'string' && saved.split !== '' && saved.split.length <= maxText ? saved.split : null;
  const parts = split && parseSplitState(saved.parts);
  return { ...(isUuid(saved.expenseId) ? { expenseId: saved.expenseId } : {}), draft,
    templateId: typeof saved.templateId === 'string' && saved.templateId.length <= maxText ? saved.templateId : '',
    templateFill: Object.fromEntries((['amount', 'merchant'] as const).flatMap((key) => typeof fill[key] === 'string' ? [[key, fill[key]]] : [])),
    ...(split ? { split } : {}), ...(parts ? { parts } : {}),
    ...(trip && isUuid(trip.id) ? { trip: { id: trip.id, ...(trip.home === true ? { home: true } : {}), ...(isRate(trip.rate) ? { rate: trip.rate } : {}) } } : {}) };
}

export function readExpenseDraft(scope: string, storage?: Storage): SavedDraft | null {
  try { return parseExpenseDraft((storage ?? localStorage).getItem(expenseDraftKey(scope))); } catch { return null; }
}
// `null` (or an empty form) removes it.
export function writeExpenseDraft(scope: string, saved: SavedDraft | null, storage?: Storage): void {
  try {
    const target = storage ?? localStorage;
    if (saved && !isEmptyDraft(saved.draft)) target.setItem(expenseDraftKey(scope), JSON.stringify(saved));
    else target.removeItem(expenseDraftKey(scope));
  } catch { /* storage denied or full: the draft lasts as long as the page */ }
}
