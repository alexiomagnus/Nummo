import { useLayoutEffect, useRef, useState, type ComponentRef } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { HelperText, Text, useTheme } from 'react-native-paper';
import { useAmountText } from '../../components/amountText';
import { tourMark } from '../../components/tourMark';
import { amountInputFits, amountRest } from '../../domain/expense';
import { useI18n } from '../../i18n/I18nProvider';
import { bezier } from '../../theme/motion';
import { motion } from '../../theme/tokens';
import { useTextScale } from '../../theme/useTextScale';
import { useReducedMotion } from '../../theme/useSizeClass';
import { gentle } from '../../components/Disclosure';

const smallest = 28;
// The amount as the protagonist of Nuova spesa (25 December, on request, after a drawing): large and centred, without a box. What is seen
// is a text; the real field lies under it, the same size, with only its caret showing.
// The sign of the currency follows the figures in both languages (27 December, on request).
// `tight` (phones): no spare height around the label and the figures. `unit`: the sign to write, when it is not enough to tell two currencies apart.
// `largest`: the size of the figures where they have room, bigger in a zone of their own (large windows).
// `start`: on the left, over the fields of its column, and not centred, with its name as large as the titles of the choices beside it
// (Nuova spesa on wide windows).
// `onSubmit`: Enter, or the keyboard's own key on phones.
export function AmountHero({ value, error, disabled, room, tight = false, largest = 64, start = false, unit, onChange, onBlur, onSubmit }: { value: string; error?: string; disabled?: boolean; room: number; tight?: boolean; largest?: number; start?: boolean; unit?: string; onChange: (value: string) => void; onBlur: () => void; onSubmit?: () => void }) {
  const { t, locale, currencyUnit, currencyDecimals, currencyName } = useI18n();
  const sign = unit ?? currencyUnit;
  const { colors, fonts } = useTheme();
  const textScale = useTextScale();
  const change = useAmountText(value, (next) => { if (amountInputFits(next)) onChange(next); });
  const rest = amountRest(value, locale === 'it-IT' ? ',' : '.', currencyDecimals);
  // Tabular digits are about 0.62 em wide, the separator 0.3, the sign of the currency 0.62 a letter and its space 0.33.
  const shown = (value || '0') + rest, digits = shown.replace(/\D/g, '').length;
  const fontSize = Math.max(smallest, Math.min(largest, Math.floor(room / textScale / (0.33 + sign.length * 0.62 + digits * 0.62 + (shown.length - digits) * 0.3))));
  const digit = [styles.type, { fontFamily: fonts.bodyLarge.fontFamily, fontSize, lineHeight: largest * (tight ? 1 : 1.15) }];
  const swap = useSignChange(sign, start);
  const ink = error ? colors.error : colors.onSurface;
  return (
    <View {...tourMark('amount')} style={[styles.root, start && styles.start]}>
      <Text variant={start ? 'titleSmall' : tight ? 'bodyMedium' : 'bodyLarge'} style={{ color: error ? colors.error : colors.onSurfaceVariant }}>{t("Importo")}</Text>
      <View ref={swap.line} onLayout={swap.measure} style={styles.line}>
        <View ref={swap.figures}>
          <TextInput value={value} onChangeText={change} inputMode={currencyDecimals === 0 ? 'numeric' : 'decimal'} autoComplete="off" readOnly={disabled} aria-disabled={disabled} aria-invalid={Boolean(error)}
            accessibilityLabel={t("Importo in {p0}, obbligatorio", { p0: currencyName })} onBlur={onBlur}
            {...(onSubmit ? { onSubmitEditing: onSubmit, enterKeyHint: 'done' as const } : null)}
            style={[digit, styles.input, { caretColor: colors.primary } as object]} />
          <Text aria-hidden style={[digit, styles.shown, { color: ink }]}>{value || '0'}<Text style={[digit, { color: colors.onSurfaceVariant, opacity: 0.7 }]}>{rest}</Text></Text>
        </View>
        <View aria-hidden ref={swap.signs}>
          <View ref={swap.entering}><Text style={[digit, { color: ink }]}>{`\u00a0${sign}`}</Text></View>
          {swap.previous !== null && <View ref={swap.leaving} style={styles.leaving}><Text style={[digit, { color: ink }]}>{`\u00a0${swap.previous}`}</Text></View>}
        </View>
      </View>
      {error && <HelperText type="error" accessibilityRole="alert">{t(error)}</HelperText>}
    </View>
  );
}

// Another currency (a trip put on or taken off): the old sign leaves upwards while the new one comes from below, and the figures slide to
// their new place, since signs differ in width and currencies in decimals (27 December, on request). Only transforms and opacity.
function useSignChange(sign: string, start: boolean) {
  const animate = !useReducedMotion();
  const [signs, setSigns] = useState<{ current: string; previous: string | null }>({ current: sign, previous: null });
  if (signs.current !== sign) setSigns({ current: sign, previous: animate ? signs.current : null });
  const line = useRef<ComponentRef<typeof View>>(null), figures = useRef<ComponentRef<typeof View>>(null), group = useRef<ComponentRef<typeof View>>(null), entering = useRef<ComponentRef<typeof View>>(null), leaving = useRef<ComponentRef<typeof View>>(null);
  // Where the line was before the change: `onLayout` answers after it, so no keystroke measures anything.
  const place = useRef<{ width: number; sign: number } | null>(null);
  const read = () => {
    const box = line.current as unknown as HTMLElement | null, mark = group.current as unknown as HTMLElement | null;
    return box && mark ? { width: box.offsetWidth, sign: mark.offsetLeft } : null;
  };
  useLayoutEffect(() => {
    if (signs.previous === null) return undefined;
    const before = place.current, after = read();
    place.current = after;
    const move: KeyframeAnimationOptions = { duration: gentle.enter, easing: bezier(gentle.easing), fill: 'backwards' };
    const node = (ref: { current: ComponentRef<typeof View> | null }) => ref.current as unknown as HTMLElement | null;
    const moves: (Animation | undefined)[] = [];
    if (before && after) {
      // The line is centred: half of the difference in width on each side.
      const shift = start ? 0 : (after.width - before.width) / 2;
      moves.push(node(figures)?.animate({ transform: [`translateX(${shift}px)`, 'none'] }, move),
        node(group)?.animate({ transform: [`translateX(${shift + before.sign - after.sign}px)`, 'none'] }, move));
    }
    moves.push(node(entering)?.animate({ transform: ['translateY(35%)', 'none'], opacity: [0, 1] }, move));
    const out = node(leaving)?.animate({ transform: ['none', 'translateY(-35%)'], opacity: [1, 0] }, { duration: motion.exit, easing: bezier(gentle.easing), fill: 'forwards' });
    if (out) out.onfinish = () => setSigns((now) => ({ ...now, previous: null }));
    return () => { for (const item of [...moves, out]) item?.cancel(); };
  }, [signs.current]);
  return { line, figures, signs: group, entering, leaving, previous: signs.previous, measure: () => { place.current = read(); } };
}

const styles = StyleSheet.create({
  root: { alignItems: 'center' },
  start: { alignItems: 'flex-start' },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', maxWidth: '100%' },
  // Same metrics for the text and the field, or the caret would drift from the digits.
  type: { fontWeight: '700', letterSpacing: 0, fontVariant: ['tabular-nums'], fontKerning: 'none', whiteSpace: 'pre' } as object,
  input: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, width: '100%', padding: 0, borderWidth: 0, color: 'transparent', outlineStyle: 'none' } as object,
  shown: { pointerEvents: 'none' },
  leaving: { position: 'absolute', top: 0, left: 0, opacity: 0, pointerEvents: 'none' },
});
