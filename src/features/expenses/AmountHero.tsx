import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { HelperText, Text, useTheme } from 'react-native-paper';
import { useAmountText } from '../../components/AmountInput';
import { amountInputFits, amountRest } from '../../domain/expense';
import { useI18n } from '../../i18n/I18nProvider';
import { radius, spacing } from '../../theme/tokens';

const largest = 64, smallest = 28;
// The amount as the protagonist of Nuova spesa (25 December, on request, after a drawing): large and centred, without a box. What is seen
// is a text; the real field lies under it, the same size, with only its caret showing.
export function AmountHero({ value, error, disabled, room, onChange, onBlur }: { value: string; error?: string; disabled?: boolean; room: number; onChange: (value: string) => void; onBlur: () => void }) {
  const { t, locale } = useI18n();
  const { colors, fonts } = useTheme();
  const [focused, setFocused] = useState(false);
  const change = useAmountText(value, (next) => { if (amountInputFits(next)) onChange(next); });
  const rest = amountRest(value, locale === 'it-IT' ? ',' : '.');
  // Tabular digits are about 0.62 em wide, the separator 0.3, the euro sign and its space 0.95.
  const shown = (value || '0') + rest, digits = shown.replace(/\D/g, '').length;
  const fontSize = Math.max(smallest, Math.min(largest, Math.floor(room / (0.95 + digits * 0.62 + (shown.length - digits) * 0.3))));
  const digit = [styles.type, { fontFamily: fonts.bodyLarge.fontFamily, fontSize, lineHeight: largest * 1.15 }];
  const ink = error ? colors.error : colors.onSurface;
  return (
    <View style={styles.root}>
      <Text variant="bodyLarge" style={{ color: error ? colors.error : colors.onSurfaceVariant }}>{t("Importo")}</Text>
      <View style={styles.line}>
        <Text aria-hidden style={[digit, { color: ink }]}>{'€\u00a0'}</Text>
        <View>
          <TextInput value={value} onChangeText={change} inputMode="decimal" autoComplete="off" readOnly={disabled} aria-disabled={disabled} aria-invalid={Boolean(error)}
            accessibilityLabel={t("Importo in euro, obbligatorio")} onFocus={() => setFocused(true)} onBlur={() => { setFocused(false); onBlur(); }}
            style={[digit, styles.input, { caretColor: colors.primary } as object]} />
          <Text aria-hidden style={[digit, styles.shown, { color: ink }]}>{value || '0'}<Text style={[digit, { color: colors.onSurfaceVariant, opacity: 0.7 }]}>{rest}</Text></Text>
        </View>
      </View>
      <View style={[styles.mark, { backgroundColor: error ? colors.error : colors.primary, opacity: focused || error ? 1 : 0 }]} />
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
  mark: { width: 48, height: 3, borderRadius: radius.pill, marginBottom: spacing.xs },
});
