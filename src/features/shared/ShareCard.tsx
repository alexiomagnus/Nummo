import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { useAmountText } from '../../components/amountText';
import { usePresence } from '../../components/Overlay';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { amountInputFits } from '../../domain/expense';
import { useI18n } from '../../i18n/I18nProvider';
import { transition } from '../../theme/motion';
import { mixColors, withAlpha } from '../../theme/palette';
import { dashedOutline, layout, motion, radius, spacing } from '../../theme/tokens';
import { useReducedMotion } from '../../theme/useSizeClass';
import { PersonCircle } from './PersonTile';

// When somebody else pays, the outline goes from one card to the other and "Paga" grows in as the old one fades (2 January 2027, on request).
const cardChange = transition(['border-color', 'background-color'], motion.long);
const pillChange = transition(['opacity', 'transform'], motion.medium);

// A person under the ring of "Dividi": one thing to touch for each choice (the double tap on a face was hard to guess). The card says who
// paid, the tick who splits, the field how much. `text` null: no amount to split yet.
// `low`: the name beside the picture, on low windows.
export function ShareCard({ low = false, id, name, tint, owner, payer, out, onlyOne, text, invalid, disabled, onPay, onToggle, onType }: {
  low?: boolean; id: string; name: string; tint: Readonly<{ background: string; label: string }>; owner: boolean; payer: boolean; out: boolean; onlyOne: boolean;
  text: string | null; invalid: boolean; disabled: boolean; onPay: () => void; onToggle: () => void; onType: (text: string) => void;
}) {
  const { t, typedAmount, currencyDecimals } = useI18n();
  const { colors, fonts, dark } = useTheme();
  const pays = usePresence(payer, motion.medium, !useReducedMotion());
  // Who pays when the page opens does not move.
  const [still, setStill] = useState(payer);
  if (still && !payer) setStill(false);
  const [focused, setFocused] = useState(false);
  const change = useAmountText(text ?? '', (next) => { if (amountInputFits(next)) onType(next); });
  const muted = { color: colors.onSurfaceVariant };
  return <View role="listitem" style={[styles.card, cardChange, { backgroundColor: out ? colors.background : mixColors(tint.background, colors.background, dark || owner ? 0.2 : 0.4),
    borderColor: payer ? colors.primary : out ? colors.outline : 'transparent' }, out && !payer && dashedOutline]}>
    <StateLayerPressable layerColor={colors.onSurface} radius={radius.group} disabled={disabled} onPress={onPay} style={[styles.press, low && styles.pressLow]}
      accessibilityRole="button" aria-pressed={payer} accessibilityLabel={`${name}: ${t("Ha pagato")}`}>
      <View style={out && styles.faded}><PersonCircle small person={id} name={name} background={tint.background} label={tint.label} /></View>
      <View style={[styles.line, low && styles.lineLow]}>
        <Text variant="titleSmall" numberOfLines={1} style={[styles.name, out && muted]}>{name}</Text>
        {pays.mounted && <View style={[styles.pill, pillChange, { backgroundColor: colors.primary }, !pays.shown && !still && styles.pillAway]}><Text variant="labelSmall" style={{ color: colors.onPrimary }}>{t("Paga")}</Text></View>}
      </View>
    </StateLayerPressable>
    {out ? <View style={styles.field}><Text variant="bodyMedium" style={muted}>{t("Non divide")}</Text></View>
      : text === null ? <View style={styles.field}><Text style={[styles.figure, muted]}>–</Text></View>
      : <TextInput value={text} onChangeText={change} inputMode={currencyDecimals === 0 ? 'numeric' : 'decimal'} autoComplete="off" readOnly={disabled} aria-disabled={disabled} aria-invalid={invalid}
        accessibilityLabel={t("Quota di {p0}", { p0: name })} placeholder={typedAmount(0)} placeholderTextColor={colors.onSurfaceVariant}
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        style={[styles.field, styles.figure, styles.input, { fontFamily: fonts.bodyLarge.fontFamily, color: colors.onSurface, caretColor: colors.primary,
          backgroundColor: withAlpha(colors.onSurface, 0.07), borderColor: invalid ? colors.error : focused ? colors.primary : 'transparent' } as object]} />}
    <StateLayerPressable layerColor={colors.onSurface} radius={radius.pill} disabled={disabled || onlyOne} onPress={onToggle} style={styles.toggle}
      accessibilityRole="checkbox" aria-checked={!out} accessibilityLabel={`${name}: ${t("Divide")}`}>
      <View style={[styles.box, { borderColor: out ? colors.outline : colors.primary, backgroundColor: out ? 'transparent' : colors.primary }]}>
        {!out && <SvgIcon shape={iconShapes.check} size={17} color={colors.onPrimary} />}
      </View>
    </StateLayerPressable>
  </View>;
}

const styles = StyleSheet.create({
  card: { minWidth: 0, borderWidth: 2, borderRadius: radius.group },
  press: { gap: spacing.sm, paddingTop: spacing.md, paddingBottom: spacing.sm, paddingHorizontal: spacing.md },
  // Room for the tick at the end.
  pressLow: { flexDirection: 'row', alignItems: 'center', paddingRight: layout.minTouch },
  lineLow: { flex: 1, minWidth: 0 },
  faded: { opacity: 0.55, alignSelf: 'flex-start' },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 22 },
  name: { flexShrink: 1, minWidth: 0 },
  pill: { borderRadius: radius.pill, paddingHorizontal: spacing.sm, paddingVertical: 2, flexShrink: 0 },
  pillAway: { opacity: 0, transform: [{ scale: 0.7 }] },
  field: { minHeight: layout.minTouch, justifyContent: 'center', marginHorizontal: spacing.sm, marginBottom: spacing.sm, paddingHorizontal: spacing.sm },
  figure: { fontSize: 22, lineHeight: 28, fontWeight: '600', fontVariant: ['tabular-nums'] },
  input: { minWidth: 0, borderWidth: 2, borderRadius: radius.tile, outlineStyle: 'none' } as object,
  toggle: { position: 'absolute', top: 0, right: 0, width: layout.minTouch, height: layout.minTouch, alignItems: 'center', justifyContent: 'center' },
  box: { width: 24, height: 24, borderWidth: 2, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
});
