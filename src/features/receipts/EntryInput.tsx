import { useRef, useState, type ComponentProps, type ComponentRef, type ReactNode } from 'react';
import { StyleSheet, TextInput, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { useAmountText } from '../../components/amountText';
import { amountInputFits, parseAmountMinor } from '../../domain/expense';
import { useI18n } from '../../i18n/I18nProvider';
import { glassSurface } from '../../theme/theme';
import { radius, spacing } from '../../theme/tokens';

// The tiles of an entry that are typed in (31 December, on request): the value itself is the field, so nothing else opens to correct it.

// A press anywhere on the tile goes to its field, and one beside the text never takes the focus away.
function useTileFocus(disabled: boolean) {
  const field = useRef<ComponentRef<typeof TextInput>>(null);
  const beside = (event: { target: EventTarget | null }) => !(event.target as Element | null)?.closest('input, textarea, button, [role="button"]');
  return { field, press: {
    onMouseDown: (event: MouseEvent) => { if (beside(event)) event.preventDefault(); },
    onClick: (event: MouseEvent) => { if (!disabled && beside(event)) field.current?.focus(); },
  } as object };
}
const ring = (color: string) => ({ borderColor: color, boxShadow: `inset 0 0 0 1px ${color}` }) as object;

type FieldProps = Omit<ComponentProps<typeof TextInput>, 'style' | 'value' | 'multiline' | 'onChange' | 'onChangeText'>;
// `missing`: required and empty, dashed in the colour of the errors. The text goes on more lines when it needs them; Enter ends it.
export function TextTile({ icon, label, value, missing = false, disabled, style, missingStyle, onChange, onFocus, onBlur, onKeyPress, ...input }: FieldProps & {
  icon: ReactNode; label: string; value: string; missing?: boolean; disabled: boolean; style: StyleProp<ViewStyle>; missingStyle: StyleProp<ViewStyle>; onChange: (value: string) => void;
}) {
  const { t } = useI18n();
  const { colors, fonts } = useTheme();
  const [focused, setFocused] = useState(false);
  const { field, press } = useTileFocus(disabled);
  return <View {...press} style={[style, glassSurface(colors), missing && [missingStyle, { borderColor: colors.error }], focused && ring(colors.primary), styles.typed, disabled && styles.disabled]}>
    {icon}
    <View style={styles.wide}>
      <Text aria-hidden variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{label}</Text>
      <TextInput ref={field} autoComplete="off" enterKeyHint="done" {...input} multiline rows={1} value={value} readOnly={disabled} aria-disabled={disabled} aria-invalid={missing}
        placeholder={t("Aggiungi")} placeholderTextColor={missing ? colors.error : colors.onSurfaceVariant}
        onFocus={(event) => { setFocused(true); onFocus?.(event); }} onBlur={(event) => { setFocused(false); onBlur?.(event); }}
        onKeyPress={(event) => {
          onKeyPress?.(event);
          const key = event.nativeEvent as unknown as KeyboardEvent;
          if (key.key !== 'Enter' || key.isComposing || event.defaultPrevented) return;
          event.preventDefault();
          field.current?.blur();
        }}
        onChangeText={(text) => onChange(text.replace(/\s*\n+\s*/g, ' '))}
        style={[fonts.titleMedium as object, styles.input, styles.text, { color: colors.onSurface, caretColor: colors.primary } as object]} />
    </View>
  </View>;
}

// The large tile: the figures are the field, with the text drawn over it as in Nuova spesa (AmountHero). `head`: the type of the entry;
// `children`: what stands under the figures. `format` and `sign`: the currency as written elsewhere in the entry.
export function AmountTile({ head, value, format, sign, large, disabled, style, onChange, children }: {
  head: ReactNode; value: string; format: (amount: number) => string; sign: string; large: boolean; disabled: boolean; style: StyleProp<ViewStyle>; onChange: (value: string) => void; children?: ReactNode;
}) {
  const { t, currencyDecimals, currencyName, typedAmount } = useI18n();
  const { colors, fonts } = useTheme();
  // As it is being typed; the AI writes "12.50" in every language.
  const [text, setText] = useState<string | null>(null);
  const { field, press } = useTileFocus(disabled);
  const amount = parseAmountMinor(value);
  const written = text ?? (amount === null ? value : typedAmount(amount));
  const change = useAmountText(written, (next) => { if (amountInputFits(next)) { setText(next); onChange(next); } });
  const ink = colors.onPrimaryContainer;
  const type = [fonts[large ? 'displaySmall' : 'headlineLarge'] as object, styles.figures, { color: ink }];
  // "€12.50" in English, "12,50 €" in Italian.
  const before = !/^\d/.test(format(0));
  return <View {...press} style={[style, { backgroundColor: colors.primaryContainer }, text !== null && ring(colors.primary), styles.typed, disabled && styles.disabled]}>
    {head}
    <View style={styles.wide}>
      <View style={styles.line}>
        {text !== null && before && <Text aria-hidden style={type}>{sign}</Text>}
        <View style={styles.amount}>
          <Text aria-hidden numberOfLines={1} style={[type, styles.shown]}>{text !== null ? text || '0' : amount === null ? '—' : format(amount)}</Text>
          <TextInput ref={field} value={written} onChangeText={change} inputMode={currencyDecimals === 0 ? 'numeric' : 'decimal'} autoComplete="off" enterKeyHint="done" selectTextOnFocus
            readOnly={disabled} aria-disabled={disabled} aria-invalid={amount === null} accessibilityLabel={t("Importo in {p0}, obbligatorio", { p0: currencyName })}
            onFocus={() => setText(written)} onBlur={() => setText(null)} onSubmitEditing={() => field.current?.blur()}
            style={[type, styles.input, styles.over, { caretColor: ink } as object]} />
        </View>
        {text !== null && !before && <Text aria-hidden style={type}>{`\u00a0${sign}`}</Text>}
      </View>
      {children}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  typed: { cursor: 'text', borderRadius: radius.control } as object,
  disabled: { opacity: 0.38 },
  wide: { alignSelf: 'stretch' },
  input: { width: '100%', padding: 0, borderWidth: 0, backgroundColor: 'transparent', outlineStyle: 'none' } as object,
  text: { fontWeight: '600', resize: 'none', fieldSizing: 'content', overflow: 'hidden' } as object,
  line: { flexDirection: 'row', alignItems: 'center' },
  amount: { flexShrink: 1, minWidth: spacing.xl },
  // Same metrics for the text and the field, or the caret would drift from the digits.
  figures: { fontWeight: '600', fontVariant: ['tabular-nums'], fontKerning: 'none', whiteSpace: 'pre' } as object,
  shown: { pointerEvents: 'none' },
  over: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, color: 'transparent' },
});
