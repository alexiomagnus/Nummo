import { useLayoutEffect, useRef, type ComponentProps } from 'react';
import { TextInput } from 'react-native-paper';
import { padDecimals } from '../domain/expense';

// Typing the decimal separator in an amount adds the two zeros and selects them, so the next digits replace them (29 November, on
// request). The text is the same string the field always held, parsed by `parseAmountMinor`. Returns the field's `onChangeText`.
export function useAmountText(value: string | undefined, onChangeText: ((text: string) => void) | undefined) {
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
  return (next: string) => {
    const { text, inserted } = padDecimals(value ?? '', next);
    padded.current = inserted ? text : null;
    onChangeText?.(text);
  };
}

// The amount fields of the app (Nuova spesa has its own: AmountHero).
// Paper does not tie its visible label to the field, so the label is also the accessible name unless a fuller one is given.
export function AmountInput({ onChangeText, value, label, accessibilityLabel, ...props }: ComponentProps<typeof TextInput>) {
  const type = useAmountText(value, onChangeText);
  return <TextInput inputMode="decimal" {...props} label={label} accessibilityLabel={accessibilityLabel ?? (typeof label === 'string' ? label : undefined)} value={value} onChangeText={type} />;
}
