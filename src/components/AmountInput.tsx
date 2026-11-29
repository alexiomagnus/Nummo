import type { ComponentProps } from 'react';
import { TextInput } from 'react-native-paper';
import { padDecimals } from '../domain/expense';

// The amount fields of the app: typing the decimal separator adds the two zeros and selects them, so the next digits replace them
// (30 November, on request). The text is the same string the field always held, parsed by `parseAmountMinor`.
export function AmountInput({ onChangeText, value, ...props }: ComponentProps<typeof TextInput>) {
  return <TextInput inputMode="decimal" {...props} value={value} onChangeText={(next) => {
    const { text, inserted } = padDecimals(value ?? '', next);
    onChangeText?.(text);
    if (!inserted) return;
    // The focused field is the one being typed in; the selection is set once React has written the new text.
    const start = text.length - 2;
    requestAnimationFrame(() => { const field = document.activeElement; if (field instanceof HTMLInputElement) field.setSelectionRange(start, text.length); });
  }} />;
}
