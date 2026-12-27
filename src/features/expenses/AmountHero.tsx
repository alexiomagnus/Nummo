import { StyleSheet, TextInput, View } from 'react-native';
import { HelperText, Text, useTheme } from 'react-native-paper';
import { useAmountText } from '../../components/amountText';
import { tourMark } from '../../components/tourMark';
import { amountInputFits, amountRest } from '../../domain/expense';
import { useI18n } from '../../i18n/I18nProvider';

const largest = 64, smallest = 28;
// The amount as the protagonist of Nuova spesa (25 December, on request, after a drawing): large and centred, without a box. What is seen
// is a text; the real field lies under it, the same size, with only its caret showing.
// The sign of the currency follows the figures in both languages (27 December, on request).
// `tight` (phones): no spare height around the label and the figures. `unit`: the sign to write, when it is not enough to tell two currencies apart.
export function AmountHero({ value, error, disabled, room, tight = false, unit, onChange, onBlur }: { value: string; error?: string; disabled?: boolean; room: number; tight?: boolean; unit?: string; onChange: (value: string) => void; onBlur: () => void }) {
  const { t, locale, currencyUnit, currencyDecimals, currencyName } = useI18n();
  const sign = unit ?? currencyUnit;
  const { colors, fonts } = useTheme();
  const change = useAmountText(value, (next) => { if (amountInputFits(next)) onChange(next); });
  const rest = amountRest(value, locale === 'it-IT' ? ',' : '.', currencyDecimals);
  // Tabular digits are about 0.62 em wide, the separator 0.3, the sign of the currency 0.62 a letter and its space 0.33.
  const shown = (value || '0') + rest, digits = shown.replace(/\D/g, '').length;
  const fontSize = Math.max(smallest, Math.min(largest, Math.floor(room / (0.33 + sign.length * 0.62 + digits * 0.62 + (shown.length - digits) * 0.3))));
  const digit = [styles.type, { fontFamily: fonts.bodyLarge.fontFamily, fontSize, lineHeight: largest * (tight ? 1 : 1.15) }];
  const ink = error ? colors.error : colors.onSurface;
  return (
    <View {...tourMark('amount')} style={styles.root}>
      <Text variant={tight ? 'bodyMedium' : 'bodyLarge'} style={{ color: error ? colors.error : colors.onSurfaceVariant }}>{t("Importo")}</Text>
      <View style={styles.line}>
        <View>
          <TextInput value={value} onChangeText={change} inputMode={currencyDecimals === 0 ? 'numeric' : 'decimal'} autoComplete="off" readOnly={disabled} aria-disabled={disabled} aria-invalid={Boolean(error)}
            accessibilityLabel={t("Importo in {p0}, obbligatorio", { p0: currencyName })} onBlur={onBlur}
            style={[digit, styles.input, { caretColor: colors.primary } as object]} />
          <Text aria-hidden style={[digit, styles.shown, { color: ink }]}>{value || '0'}<Text style={[digit, { color: colors.onSurfaceVariant, opacity: 0.7 }]}>{rest}</Text></Text>
        </View>
        <Text aria-hidden style={[digit, { color: ink }]}>{`\u00a0${sign}`}</Text>
      </View>
      {error && <HelperText type="error" accessibilityRole="alert">{t(error)}</HelperText>}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: 'center' },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', maxWidth: '100%' },
  // Same metrics for the text and the field, or the caret would drift from the digits.
  type: { fontWeight: '700', letterSpacing: 0, fontVariant: ['tabular-nums'], fontKerning: 'none', whiteSpace: 'pre' } as object,
  input: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, width: '100%', padding: 0, borderWidth: 0, color: 'transparent', outlineStyle: 'none' } as object,
  shown: { pointerEvents: 'none' },
});
