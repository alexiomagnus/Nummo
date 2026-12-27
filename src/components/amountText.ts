import { useLayoutEffect, useRef } from 'react';
import { padDecimals, ungroupAmount } from '../domain/expense';
import { useI18n } from '../i18n/I18nProvider';

// Typing the decimal separator in an amount adds the two zeros and selects them, so the next digits replace them (29 November, on
// request). The text is the same string the field always held, parsed by `parseAmountMinor`. Returns the field's `onChangeText`.
export function useAmountText(value: string | undefined, onChangeText: ((text: string) => void) | undefined) {
  const { currencyDecimals, locale } = useI18n();
  // Selected in the same update that writes the zeros: a frame later, a digit typed quickly landed after them ("12,005") and was
  // refused, saving 12,00 for 12,50 (audit of 24 December).
  const padded = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (padded.current === null || padded.current !== value) return;
    padded.current = null;
    // The focused field is the one being typed in.
    const field = document.activeElement;
    if (field instanceof HTMLInputElement && field.value === value) field.setSelectionRange(value.length - 2, value.length);
  }, [value]);
  return (typed: string) => {
    const next = ungroupAmount(value ?? '', typed, locale === 'it-IT' ? ',' : '.');
    // A currency without decimals: the separator is not taken (deleting one that is there is).
    if (currencyDecimals === 0 && /[,.]/.test(next) && next.length > (value ?? '').length) return;
    const { text, inserted } = padDecimals(value ?? '', next);
    padded.current = inserted ? text : null;
    onChangeText?.(text);
  };
}
