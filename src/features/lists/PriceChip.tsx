import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { useAmountText } from '../../components/amountText';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { amountInputFits } from '../../domain/expense';
import { useI18n } from '../../i18n/I18nProvider';
import { layout, radius, spacing } from '../../theme/tokens';

// The price of a product as a chip in its row: filled once there is one, dashed with its name while it is missing. The field is taller
// than the chip drawn under it, so it stays comfortable to touch. `onSubmit`: Enter keeps the focus and calls it (a new product).
export function PriceChip({ value, error, label, onChange, onBlur, onSubmit }: {
  value: string; error: boolean; label: string; onChange: (value: string) => void; onBlur?: () => void; onSubmit?: () => void;
}) {
  const { t, currencyUnit, currencyDecimals } = useI18n();
  const { colors, fonts } = useTheme();
  const [focused, setFocused] = useState(false);
  const empty = value === '' && !focused;
  const ink = error ? colors.error : empty ? colors.onSurfaceVariant : colors.onSecondaryContainer;
  const type = useAmountText(value, (next) => { if (amountInputFits(next)) onChange(next); });
  return <View style={styles.row}>
    <View aria-hidden pointerEvents="none" style={[styles.chip, empty ? { borderColor: colors.outline, borderStyle: 'dashed' }
      : { backgroundColor: colors.secondaryContainer, borderColor: error ? colors.error : focused ? colors.primary : colors.secondaryContainer }]} />
    {empty && <View aria-hidden pointerEvents="none" style={styles.empty}>
      <SvgIcon shape={iconShapes.plus} size={14} color={ink} /><Text variant="bodyMedium" style={{ color: ink }}>{t("Prezzo")}</Text>
    </View>}
    <TextInput value={value} inputMode={currencyDecimals === 0 ? 'numeric' : 'decimal'} autoComplete="off" accessibilityLabel={label} aria-invalid={error} onChangeText={type}
      style={[fonts.bodyLarge as object, styles.input, { color: ink, caretColor: colors.primary } as object]}
      onFocus={() => setFocused(true)} onBlur={() => { setFocused(false); onBlur?.(); }} onSubmitEditing={onSubmit} blurOnSubmit={!onSubmit} returnKeyType="done" enterKeyHint="done" />
    {!empty && <Text variant="bodyMedium" aria-hidden style={[styles.unit, { color: ink }]}>{currencyUnit}</Text>}
  </View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', width: 104, marginRight: spacing.md },
  chip: { position: 'absolute', left: 0, right: 0, top: 6, bottom: 6, borderWidth: 1, borderRadius: radius.tile },
  empty: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs },
  unit: { paddingRight: spacing.md, paddingLeft: spacing.xs },
  // `relative`: over the chip, which is positioned.
  input: { position: 'relative', flex: 1, minWidth: 0, height: layout.minTouch, paddingVertical: 0, paddingHorizontal: spacing.xs, borderWidth: 0, backgroundColor: 'transparent', outlineStyle: 'none', fontSize: 14, textAlign: 'right', fontVariant: ['tabular-nums'] } as object,
});
