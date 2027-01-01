import { useState, type ReactNode } from 'react';
import { StyleSheet, TextInput, View, type StyleProp, type TextInputProps, type TextStyle, type ViewStyle } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { useI18n } from '../i18n/I18nProvider';
import { layout, radius, spacing } from '../theme/tokens';
import { useAmountText } from './amountText';
import { FieldBox, fieldRowHeight } from './FieldRow';
import { useFittingText } from './fittingText';
import { StateLayerPressable } from './StateLayerPressable';
import { SvgIcon, iconShapes } from './SvgIcon';

type Props = Omit<TextInputProps, 'style' | 'placeholder' | 'multiline' | 'numberOfLines' | 'editable'> & {
  // The name, in the place of the text until something is written. `shortLabel`: where the full one does not fit, from the longest.
  label: string;
  shortLabel?: string | readonly string[];
  // The name stays on the left and the text is on the right: for a value that says nothing by itself (a day, a total).
  keepLabel?: boolean;
  // In place of the name while the field is empty, for an example of what to write.
  example?: string;
  value: string;
  error?: boolean;
  disabled?: boolean;
  // Leading icon: one of the shapes, or a drawing of its own.
  icon?: string | ReactNode;
  // Shown beside a written value ("€", "CHF").
  unit?: string;
  // A pressable at the right edge (48 dp).
  trailing?: ReactNode;
  // Several lines: how many are always there; a longer text adds more.
  lines?: number;
  // The count of characters, always there in the corner of a field with `lines`.
  max?: number;
  // Taller and with larger text, where there is room to spare (Nuova spesa on wide windows; 1 January 2027, on request). The name keeps
  // the size of the other fields.
  large?: boolean;
  // Without a box of its own: it sits in one (MonthSearchCard). No outline on focus either (26 December, on request: a box inside the
  // box): the icon takes the accent, beside the caret.
  plain?: boolean;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
};

const lineHeight = 24;
const largeLine = 28;
const largeHeight = 72;
const iconSize = 24;

// Every field to type in (25 December, on request): the box of the rows of Nuova spesa (FieldBox), the name inside until something is
// written, the text from the left edge. The name is also the accessible one unless a fuller one is given. What is drawn over the field
// never takes the press: the whole box is the field.
export function TextField({ label, shortLabel, keepLabel = false, example, value, error = false, disabled = false, icon, unit, trailing, lines, max, large = false, plain = false, style, textStyle, readOnly, accessibilityLabel, onFocus, onBlur, ...input }: Props) {
  const { colors, fonts } = useTheme();
  const [focused, setFocused] = useState(false);
  const start = spacing.lg + (icon ? iconSize + spacing.md : 0);
  const end = trailing ? layout.minTouch : spacing.lg;
  const name = useFittingText(shortLabel ? [label].concat(shortLabel) : [label], { variant: 'bodyLarge', inset: start + end + 2 });
  const line = large ? largeLine : lineHeight;
  // One line sits in the middle of the box.
  const above = large ? (largeHeight - 2 - largeLine) / 2 : 13, below = max === undefined ? above : 28;
  const quiet = { color: error ? colors.error : colors.onSurfaceVariant };
  const showUnit = unit !== undefined && value !== '';
  return (
    <View style={style} onLayout={name.onLayout}>
      {name.probes}
      <FieldBox error={error} focused={focused && !plain} disabled={disabled} style={[styles.box, plain && styles.plain]}>
        <TextInput autoComplete="off" {...input} value={value} multiline={lines !== undefined} rows={lines === undefined ? undefined : 1}
          placeholder={keepLabel ? undefined : example ?? name.text} placeholderTextColor={quiet.color}
          readOnly={disabled || readOnly} aria-disabled={disabled || readOnly} aria-invalid={error} accessibilityLabel={accessibilityLabel ?? label}
          onFocus={(event) => { setFocused(true); onFocus?.(event); }} onBlur={(event) => { setFocused(false); onBlur?.(event); }}
          style={[fonts.bodyLarge as object, styles.input, { color: colors.onSurface, caretColor: colors.primary } as object,
            { paddingLeft: start + (showUnit && !keepLabel ? unitRoom(unit) : 0), paddingRight: end + (showUnit && keepLabel ? unitRoom(unit) : 0) }, large && [value === '' ? styles.largeName : styles.largeText, { minHeight: largeHeight - 2 }], keepLabel && styles.right, input.secureTextEntry && styles.secret,
            lines !== undefined && [styles.lines, { minHeight: Math.max(70, lines * line + above + below), paddingTop: above, paddingBottom: below } as object], textStyle]} />
        {icon && <View aria-hidden pointerEvents="none" style={[styles.over, styles.icon]}>{typeof icon === 'string' ? <SvgIcon shape={icon} size={iconSize} color={plain && focused ? colors.primary : quiet.color} /> : icon}</View>}
        {keepLabel && <View aria-hidden pointerEvents="none" style={[styles.over, { left: start }]}><Text variant="bodyLarge" style={quiet}>{label}</Text></View>}
        {showUnit && <View aria-hidden pointerEvents="none" style={[styles.over, keepLabel ? { right: end } : { left: start }]}><Text variant="bodyLarge" style={quiet}>{unit}</Text></View>}
        {trailing && <View style={styles.trailing}>{trailing}</View>}
        {max !== undefined && <Text variant="bodySmall" aria-hidden style={[styles.count, { color: colors.onSurfaceVariant }]}>{Array.from(value).length}/{max}</Text>}
      </FieldBox>
    </View>
  );
}

// An amount in the archive's currency (Nuova spesa has its own large one: AmountHero).
export function AmountField({ value, onChangeText, ...props }: Omit<Props, 'unit' | 'inputMode'>) {
  const type = useAmountText(value, onChangeText);
  const { currencyUnit, currencyDecimals } = useI18n();
  return <TextField {...props} unit={currencyUnit} inputMode={currencyDecimals === 0 ? 'numeric' : 'decimal'} value={value} onChangeText={type} />;
}

// A search: the lens and, with something written, the cross that clears it.
export function SearchField({ value, onChange, ...props }: Pick<Props, 'label' | 'shortLabel' | 'value' | 'plain' | 'style'> & { onChange: (value: string) => void }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  return <TextField {...props} value={value} onChangeText={onChange} autoCorrect={false} icon={iconShapes.search}
    trailing={value ? <StateLayerPressable layerColor={colors.onSurface} radius={radius.input} accessibilityRole="button" accessibilityLabel={t("Cancella ricerca")}
      onPress={() => onChange('')} style={styles.clear}><SvgIcon shape={iconShapes.close} size={iconSize} color={colors.onSurfaceVariant} /></StateLayerPressable> : undefined} />;
}

// 18 for one sign; codes and longer signs ("CHF") take about 12 a letter.
const unitRoom = (unit: string) => 6 + 12 * unit.length;
const styles = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'stretch' },
  plain: { backgroundColor: 'transparent', borderColor: 'transparent' },
  input: { flex: 1, minWidth: 0, minHeight: fieldRowHeight - 2, paddingVertical: 0, borderWidth: 0, borderRadius: radius.input, backgroundColor: 'transparent', outlineStyle: 'none', textOverflow: 'ellipsis' } as object,
  right: { textAlign: 'right' },
  // A hidden value is all dots: the ellipsis of a long one looked like three dots of another size at its end (26 December, on report).
  secret: { textOverflow: 'clip' } as object,
  largeText: { fontSize: 20, lineHeight: largeLine },
  largeName: { lineHeight: largeLine },
  lines: { maxHeight: 240, resize: 'none', fieldSizing: 'content' } as object,
  over: { position: 'absolute', top: 0, height: fieldRowHeight - 2, justifyContent: 'center' },
  icon: { left: spacing.lg },
  trailing: { position: 'absolute', right: 0, top: 0 },
  clear: { width: layout.minTouch, height: fieldRowHeight - 2, alignItems: 'center', justifyContent: 'center' },
  count: { position: 'absolute', right: spacing.lg, bottom: 7, pointerEvents: 'none', fontVariant: ['tabular-nums'] },
});
