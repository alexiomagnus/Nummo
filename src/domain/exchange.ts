// Exchange rates and amounts paid in another currency (pure). A rate is a decimal STRING: units of the archive's currency for one unit
// of the other ("1.1955" euros for a pound, "0.000050743" for a rupiah). The arithmetic is on integers, never on floating point.
import { currencyStep, isCurrency, type Currency } from './currency.ts';
import { expensePolicy } from './policy.ts';

// What was paid, in the currency it was paid in, and the rate that gave the expense its `amount_minor`. The amount of the expense stays in
// the archive's currency, so every total, budget and chart works as for any other expense. `rate` never changes afterwards by itself.
export type OriginalAmount = Readonly<{ currency: Currency; amount_minor: number; rate: string }>;

const ratePattern = /^(0|[1-9][0-9]{0,8})(\.[0-9]{0,9}[1-9])?$/;
export const isRate = (value: unknown): value is string => typeof value === 'string' && value !== '0' && ratePattern.test(value);

// A rate typed by hand or read from a service, in its one written form; null when it is not a usable positive number. Digits after the
// tenth decimal are dropped.
export function normalizeRate(text: string): string | null {
  const match = /^(\d{1,12})(?:[.,](\d*))?$/.exec(text.trim());
  if (!match) return null;
  const whole = match[1]!.replace(/^0+(?=\d)/, '');
  const decimals = (match[2] ?? '').slice(0, 10).replace(/0+$/, '');
  const rate = decimals ? `${whole}.${decimals}` : whole;
  return isRate(rate) ? rate : null;
}
// The same, from a number (JSON): small ones would be written "5.0743e-5".
export const rateOfNumber = (value: number): string | null => Number.isFinite(value) && value > 0 && value < 1e9 ? normalizeRate(value.toFixed(10)) : null;

const scaled = (rate: string) => {
  const [whole = '0', decimals = ''] = rate.split('.');
  return { value: BigInt(whole + decimals), scale: BigInt(10) ** BigInt(decimals.length) };
};
const rounded = (value: bigint, by: bigint) => (value * BigInt(2) + by) / (by * BigInt(2));
// To the smallest part `currency` is written with, at least one of it: something was paid. Null beyond the largest amount.
function fit(value: bigint, by: bigint, currency: Currency): number | null {
  const step = BigInt(currencyStep(currency));
  const amount = Number(rounded(value, by * step) * step) || Number(step);
  return amount <= expensePolicy.maxAmountMinor ? amount : null;
}
// Hundredths of the other currency → hundredths of `home`, and back.
export function toHome(amountMinor: number, rate: string, home: Currency): number | null {
  const { value, scale } = scaled(rate);
  return fit(BigInt(amountMinor) * value, scale, home);
}
export function fromHome(amountMinor: number, rate: string, currency: Currency): number | null {
  const { value, scale } = scaled(rate);
  return fit(BigInt(amountMinor) * scale, value, currency);
}
// The rate a known charge implies: the bank's own, when the expense is corrected to what was really taken.
export const impliedRate = (chargedMinor: number, originalMinor: number): string | null => {
  const digits = BigInt(10) ** BigInt(10);
  const value = rounded(BigInt(chargedMinor) * digits, BigInt(originalMinor)).toString().padStart(11, '0');
  return normalizeRate(`${value.slice(0, -10)}.${value.slice(-10)}`);
};

// How many units a rate is written for: "100 ¥ = 0,58 €" says more than "1 ¥ = 0,0058 €". The rate itself is always for one.
export function rateUnit(rate: string): number {
  let unit = 1;
  while (unit < 1_000_000 && Number(rate) * unit < 0.1) unit *= 10;
  return unit;
}
// Moves the decimal point of a rate.
function shift(rate: string, places: number): string {
  const [whole = '0', decimals = ''] = rate.split('.');
  const point = whole.length + places;
  const digits = '0'.repeat(Math.max(0, 1 - point)) + (whole + decimals).padEnd(point, '0');
  const at = Math.max(1, point);
  return `${digits.slice(0, at)}.${digits.slice(at)}`;
}
const zeros = (unit: number) => String(unit).length - 1;
// The rate for `unit` units, as its field holds it, and back.
export const rateText = (rate: string, unit: number, decimal: ',' | '.'): string => (normalizeRate(shift(rate, zeros(unit))) ?? rate).replace('.', decimal);
export function rateFromText(text: string, unit: number): string | null {
  const match = /^\s*(\d{1,12})(?:[.,](\d*))?\s*$/.exec(text);
  return match ? normalizeRate(shift(match[2] ? `${match[1]}.${match[2]}` : match[1]!, -zeros(unit))) : null;
}

// Untrusted input. `undefined`: not there; null: not valid.
export function parseOriginal(value: unknown): OriginalAmount | null | undefined {
  if (value === undefined || value === null) return undefined;
  const v = value as Partial<OriginalAmount>;
  return typeof value === 'object' && isCurrency(v.currency) && Number.isSafeInteger(v.amount_minor) && v.amount_minor! > 0 && v.amount_minor! <= expensePolicy.maxAmountMinor && isRate(v.rate)
    ? { currency: v.currency, amount_minor: v.amount_minor!, rate: v.rate } : null;
}
// One string in Firestore ("GBP:4850:1.1955"), checked by one expression of the Rules.
export const encodeOriginal = (original: OriginalAmount): string => `${original.currency}:${original.amount_minor}:${original.rate}`;
export function decodeOriginal(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const [currency, amount, rate, ...rest] = value.split(':');
  return rest.length || !/^[1-9]\d*$/.test(amount ?? '') ? false : { currency, amount_minor: Number(amount), rate };
}
