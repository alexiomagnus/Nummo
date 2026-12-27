// Correcting a main currency chosen by mistake (pure; Standard only, 27 December, on request): the numbers stay as they are and only their
// currency changes. Never a conversion.
import { currencyDecimals, type Currency } from './currency.ts';
import type { QuickRow } from './quickAi.ts';

export const correctionWithTrips = 'L’archivio contiene viaggi o spese pagate in un’altra valuta. I loro cambi sono calcolati sulla valuta attuale, quindi non si può correggere.';
export const correctionWithCents = 'Questa valuta non ha decimali, ma l’archivio contiene importi con i centesimi.';

// Every stored amount is a number under a key ending in `_minor`, wherever it is nested.
export function hasCents(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(hasCents);
  if (!value || typeof value !== 'object') return false;
  return Object.entries(value).some(([key, item]) => typeof item === 'number' ? key.endsWith('_minor') && item % 100 !== 0 : hasCents(item));
}

// Why the archive cannot take `next`; null when it can. Rates are towards the old currency: what they gave would be wrong in the new one.
// Without `next`, only what forbids every currency.
export function correctionError(archive: { trips: readonly unknown[]; expenses: readonly { original?: unknown }[] }, next?: Currency): string | null {
  if (archive.trips.length > 0 || archive.expenses.some((expense) => expense.original)) return correctionWithTrips;
  return next && currencyDecimals(next) === 0 && hasCents(archive) ? correctionWithCents : null;
}

// An entry of an AI draft read during a trip that is gone: paid in the old main currency it is an ordinary one, otherwise its amount is
// left to be converted by hand, like any other foreign one.
export function correctedRow(row: QuickRow, from: Currency): QuickRow {
  if (!row.trip) return row;
  const { trip, ...rest } = row;
  return trip.currency === from || !rest.amount ? rest : { ...rest, amount: '', foreign: `${rest.amount} ${trip.currency}` };
}
