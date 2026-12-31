import { useEffect, useRef, useState, type ComponentRef, type ReactNode, type RefObject } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { HelperText, Text, useTheme } from 'react-native-paper';
import { useAmountText } from '../../components/amountText';
import { amountInputFits, amountRest } from '../../domain/expense';
import { useI18n } from '../../i18n/I18nProvider';
import { spacing } from '../../theme/tokens';
import { useTextScale } from '../../theme/useTextScale';

const largest = 48, smallest = 24;

// The total as the title of an open list, over what it stands for and the products bought (31 December, chosen among six drawings: it
// replaces the pill at the bottom). `onShown`: whether the figure is in view, so that the top bar can repeat it once it has scrolled away.
export function ListTotal({ caption, count, onShown, children }: { caption: string; count: string; onShown: (shown: boolean) => void; children: ReactNode }) {
  const { colors } = useTheme();
  const figure = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => {
    const node = figure.current as unknown as HTMLElement | null;
    // Against the scroller, not the window: the screen slides in from below, where nothing is in view yet.
    const root = node?.closest('[data-screen-scroll]');
    if (!node || !root) return undefined;
    const observer = new IntersectionObserver((entries) => onShown(entries[entries.length - 1]!.isIntersecting), { root });
    observer.observe(node);
    return () => { observer.disconnect(); onShown(true); };
  }, [onShown]);
  const muted = { color: colors.onSurfaceVariant };
  return (
    <View style={styles.root}>
      <View ref={figure}>{children}</View>
      <View aria-live="polite" style={styles.captions}>
        <Text variant="bodyMedium" style={muted}>{caption}</Text>
        <Text variant="bodyMedium" style={muted}>{count}</Text>
      </View>
    </View>
  );
}

// The figure as large as its room allows. Tabular digits are about 0.62 em wide, letters and signs of a currency up to 0.7, the rest 0.33.
function useFigure(text: string) {
  const { fonts } = useTheme();
  const scale = useTextScale();
  const [room, setRoom] = useState(280);
  const width = [...text].reduce((sum, sign) => sum + (/\d/.test(sign) ? 0.62 : /[.,\s]/.test(sign) ? 0.33 : 0.7), 0);
  const fontSize = Math.max(smallest, Math.min(largest, Math.floor(room / scale / width)));
  return { style: [styles.figure, { fontFamily: fonts.bodyLarge.fontFamily, fontSize, lineHeight: largest * 1.15 }], measure: setRoom };
}

// Detailed list: the sum of the prices.
export function TotalFigure({ amount }: { amount: string }) {
  const { colors } = useTheme();
  const { style, measure } = useFigure(amount);
  return <View aria-live="polite" onLayout={(event) => measure(event.nativeEvent.layout.width)}><Text style={[style, { color: colors.onSurface }]}>{amount}</Text></View>;
}

// Quick list: the total is written here, over a line that tells it is a field. As in AmountHero, what is seen is a text and the real field
// lies over it with only its caret showing.
export function TotalField({ value, error, field, onChange, onSave, onSubmit }: {
  value: string; error: string | null; field: RefObject<ComponentRef<typeof TextInput> | null>; onChange: (value: string) => void; onSave: () => void; onSubmit: () => void;
}) {
  const { t, locale, currencyName, currencyUnit, currencyDecimals } = useI18n();
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  const change = useAmountText(value, (next) => { if (amountInputFits(next)) onChange(next); });
  const rest = amountRest(value, locale === 'it-IT' ? ',' : '.', currencyDecimals), sign = `\u00a0${currencyUnit}`;
  const { style, measure } = useFigure((value || '0') + rest + sign);
  const quiet = { color: error ? colors.error : colors.onSurfaceVariant };
  return <View>
    <View onLayout={(event) => measure(event.nativeEvent.layout.width)}
      style={[styles.field, { borderColor: error ? colors.error : focused ? colors.primary : colors.outline }]}>
      <Text aria-hidden style={[style, styles.shown, value ? { color: error ? colors.error : colors.onSurface } : quiet]}>{value || '0'}<Text style={[style, quiet]}>{rest + sign}</Text></Text>
      <TextInput ref={field} value={value} onChangeText={change} inputMode={currencyDecimals === 0 ? 'numeric' : 'decimal'} autoComplete="off" aria-invalid={Boolean(error)}
        accessibilityLabel={t("Totale spesa in {p0}, facoltativo", { p0: currencyName })} onFocus={() => setFocused(true)} onBlur={() => { setFocused(false); onSave(); }}
        onSubmitEditing={onSubmit} blurOnSubmit={false} returnKeyType="done" enterKeyHint="done" style={[style, styles.input, { caretColor: colors.primary } as object]} />
    </View>
    {error && <HelperText type="error" accessibilityRole="alert" style={styles.error}>{t(error)}</HelperText>}
  </View>;
}

const styles = StyleSheet.create({
  root: { gap: spacing.xs, paddingHorizontal: spacing.xs },
  captions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: spacing.md },
  // Same metrics for the text and the field, or the caret would drift from the digits.
  figure: { fontWeight: '600', letterSpacing: 0, fontVariant: ['tabular-nums'], fontKerning: 'none', whiteSpace: 'pre' } as object,
  field: { borderBottomWidth: 2 },
  shown: { pointerEvents: 'none' },
  input: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, width: '100%', padding: 0, borderWidth: 0, color: 'transparent', backgroundColor: 'transparent', outlineStyle: 'none' } as object,
  error: { paddingHorizontal: 0 },
});
