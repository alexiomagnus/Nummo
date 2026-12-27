import { isRate, rateOfNumber } from '../domain/exchange.ts';
import type { Currency } from '../domain/currency.ts';
import { civilToday, isValidDate } from '../domain/policy.ts';

// Reference rate of the day from Frankfurter (frankfurter.dev): public, without a key or an account. Asked from the page of a trip and
// by Nuova spesa while a trip in another currency is chosen. The request carries the two currency codes and nothing else: no amount, no cookie,
// no address of the page. The service may date the latest rate a day ahead: it is said to be of today at most.
const endpoint = 'https://api.frankfurter.dev/v2/rates';
const timeoutMs = 8000;
export const rateUnavailable = 'Cambio non disponibile: controlla la connessione o scrivilo a mano.';

export async function fetchRate(currency: Currency, home: Currency, get: typeof fetch = fetch, today = civilToday()): Promise<{ rate: string; date: string }> {
  try {
    const response = await get(`${endpoint}?base=${currency}&quotes=${home}`, { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) });
    const found = response.ok ? (await response.json() as { base?: unknown; quote?: unknown; rate?: unknown; date?: unknown }[]).find((row) => row.base === currency && row.quote === home) : undefined;
    const rate = typeof found?.rate === 'number' ? rateOfNumber(found.rate) : null;
    if (rate && typeof found?.date === 'string' && isValidDate(found.date)) return { rate, date: found.date > today ? today : found.date };
  } catch { /* offline, too slow, or an answer in another shape */ }
  throw new Error(rateUnavailable);
}

// The last rate received for each pair, on this device: offline, a new expense uses it instead of the older one saved in the trip.
export const ratesKey = 'nummo.rates.v1';
export type KnownRate = Readonly<{ rate: string; at: number }>;
// The service publishes a rate a day: asking more often than this brings nothing.
export const rateFreshMs = 6 * 3_600_000;
type Memory = Pick<Storage, 'getItem' | 'setItem'>;
const readAll = (memory: Memory): Record<string, unknown> => {
  let data: unknown;
  try { data = JSON.parse(memory.getItem(ratesKey) ?? '{}'); } catch { data = null; }
  return data && typeof data === 'object' && !Array.isArray(data) ? data as Record<string, unknown> : {};
};
export function knownRate(currency: Currency, home: Currency, memory: Memory = localStorage): KnownRate | null {
  try {
    const found = readAll(memory)[`${currency}-${home}`] as Partial<KnownRate> | undefined;
    return found && isRate(found.rate) && typeof found.at === 'number' && Number.isFinite(found.at) ? { rate: found.rate, at: found.at } : null;
  } catch { return null; }
}
export const isFresh = (known: KnownRate | null, now = Date.now()): boolean => known !== null && known.at <= now && now - known.at < rateFreshMs;
export function rememberRate(currency: Currency, home: Currency, rate: string, memory: Memory = localStorage, now = Date.now()): void {
  try { memory.setItem(ratesKey, JSON.stringify({ ...readAll(memory), [`${currency}-${home}`]: { rate, at: now } })); } catch { /* storage denied: asked again next time */ }
}
export async function latestRate(currency: Currency, home: Currency) {
  const found = await fetchRate(currency, home);
  rememberRate(currency, home, found.rate);
  return found;
}
