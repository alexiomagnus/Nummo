import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { StyleSheet, TextInput as NativeInput, View, type ViewStyle } from 'react-native';
import { HelperText, Text, useTheme } from 'react-native-paper';
import { useAmountText } from '../../components/amountText';
import { DatePickerDialog } from '../../components/DateField';
import { Disclosure } from '../../components/Disclosure';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { parseAmountMinor, type ExpenseDraft, type FieldErrors } from '../../domain/expense';
import { civilToday, isValidDate } from '../../domain/policy';
import { maxPromoAfter } from '../../domain/pricing';
import { occurrenceDateAt } from '../../domain/recurrence';
import { maxFirstPaymentDate } from '../../domain/trial';
import { useI18n } from '../../i18n/I18nProvider';
import { choiceLabel, shapeMorph } from '../../theme/motion';
import { withAlpha } from '../../theme/palette';
import { glassOf } from '../../theme/theme';
import { groupGap, layout, radius, spacing } from '../../theme/tokens';
import { useWindowWidth } from '../../theme/useSizeClass';
import { useTextScale } from '../../theme/useTextScale';
import { renewalDate } from './PriceSchedule';

// Free trial and promotional price of a new subscription (1 January 2027, chosen among six drawings): two buttons shaped like those of the
// frequency above them, each on or off by itself, and under them what they ask for, in joined boxes. `wide`: the boxes on one row.
// Turning one on fills in a first payment after a month and one payment at the starting price, the amount typed above.
export function RepeatOptions({ draft, startDate, errors, disabled, wide, onChange }: {
  draft: ExpenseDraft; startDate: string; errors: FieldErrors; disabled: boolean; wide: boolean; onChange: (patch: Partial<ExpenseDraft>) => void;
}) {
  const { t, locale, formatAmount, formatDate } = useI18n();
  const { colors } = useTheme();
  const [picking, setPicking] = useState(false);
  const { trial, promo, firstPaymentDate, recurrence } = draft;
  const validStart = isValidDate(startDate);
  const dayAfterStart = validStart ? new Date(Date.parse(`${startDate}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10) : civilToday();
  const payments = /^\d{1,3}$/.test(draft.promoAfter.trim()) ? Number(draft.promoAfter) : 0;
  const first = parseAmountMinor(draft.amount);
  const then = parseAmountMinor(draft.promoAmount);
  const billingStart = trial && firstPaymentDate ? firstPaymentDate : startDate;
  const summary = promo && first !== null && then !== null && payments >= 1 && recurrence
    ? t("{p0} per {p1}, poi {p2} dal {p3}° rinnovo ({p4}).", { p0: formatAmount(first), p1: payments === 1 ? t("il primo pagamento") : t("i primi {p0} pagamenti", { p0: payments }), p2: formatAmount(then), p3: payments, p4: renewalDate(billingStart, recurrence, payments, locale) }) : null;
  const problems = [trial && errors.firstPaymentDate, promo && errors.promoAmount, promo && errors.promoAfter].filter((problem): problem is string => Boolean(problem));
  const shownDate = formatDate(firstPaymentDate || civilToday());

  // Large corners only where the group ends.
  const firstBox = <StateLayerPressable layerColor={colors.onSurface} radius={radius.groupInner} disabled={disabled} accessibilityRole="button" aria-haspopup="dialog" aria-expanded={picking} aria-invalid={Boolean(errors.firstPaymentDate)}
    accessibilityLabel={t("{p0}: {p1}. Cambia data", { p0: t("Primo pagamento"), p1: shownDate })} onPress={() => setPicking(true)}
    style={[styles.box, boxColors(colors, Boolean(errors.firstPaymentDate)), wide ? corners(true, !promo, !promo, true) : corners(true, true, !promo, !promo), shapeMorph]}>
    <BoxText label={t("Primo pagamento")} error={Boolean(errors.firstPaymentDate)}><Text variant="titleMedium" style={styles.value}>{shownDate}</Text></BoxText>
    <SvgIcon shape={iconShapes.calendar} size={20} color={colors.onSurfaceVariant} />
  </StateLayerPressable>;
  const promoBoxes = <>
    <PaymentsBox value={draft.promoAfter} payments={payments} error={Boolean(errors.promoAfter)} disabled={disabled} corners={wide ? corners(!trial, false, false, !trial) : corners(!trial, false, false, true)}
      onChange={(promoAfter) => onChange({ promoAfter })} />
    <ThenBox value={draft.promoAmount} error={Boolean(errors.promoAmount)} disabled={disabled} corners={wide ? corners(false, true, true, false) : corners(false, !trial, true, false)} onChange={(promoAmount) => onChange({ promoAmount })} />
  </>;
  return <View style={styles.root}>
    <View style={styles.row}>
      <Toggle label={t("Prova gratuita")} on={trial} side="start" disabled={disabled}
        onPress={() => onChange({ trial: !trial, ...(!trial && !firstPaymentDate && validStart ? { firstPaymentDate: occurrenceDateAt(startDate, 'monthly', 1) } : {}) })} />
      <Toggle label={t("Promozione")} name={t("Prezzo promozionale")} on={promo} side="end" disabled={disabled} onPress={() => onChange({ promo: !promo, ...(!promo && payments < 1 ? { promoAfter: '1' } : {}) })} />
    </View>
    {/* The gaps are inside, so they open and close with the boxes. */}
    {wide ? <Disclosure grow gentle appear={false} open={trial || promo}><View style={[styles.row, styles.first]}>{trial && firstBox}{promo && promoBoxes}</View></Disclosure> : <>
      <Disclosure grow gentle appear={false} open={trial}><View style={[styles.row, styles.first]}>{firstBox}</View></Disclosure>
      <Disclosure grow gentle appear={false} open={promo}><View style={[styles.row, trial ? styles.next : styles.first]}>{promoBoxes}</View></Disclosure>
    </>}
    {problems.map((problem) => <HelperText key={problem} type="error" accessibilityRole="alert" style={styles.helper}>{t(problem)}</HelperText>)}
    {summary && <Text variant="bodySmall" style={[styles.summary, { color: colors.onSurfaceVariant }]}>{summary}</Text>}
    <DatePickerDialog visible={picking} value={firstPaymentDate} minDate={dayAfterStart} maxDate={maxFirstPaymentDate} onDismiss={() => setPicking(false)}
      onConfirm={(date) => { setPicking(false); onChange({ firstPaymentDate: date || civilToday() }); }} />
  </View>;
}

// Looks like a tile of SegmentedButtons, but the two do not exclude each other: a switch each.
function Toggle({ label, name = label, on, side, disabled, onPress }: { label: string; name?: string; on: boolean; side: 'start' | 'end'; disabled: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  const glass = glassOf(colors);
  const narrow = useWindowWidth() < 360;
  // No room for the icon in half a small phone or with large system text.
  const plain = useTextScale() > 1.15 || narrow;
  const color = on ? colors.onPrimaryContainer : colors.onSurface;
  const shape = on ? { borderRadius: radius.group } : side === 'start' ? corners(true, false, false, true, radius.group) : corners(false, true, true, false, radius.group);
  return <StateLayerPressable layerColor={color} accessibilityRole="switch" aria-checked={on} aria-disabled={disabled} accessibilityLabel={name} disabled={disabled} onPress={onPress}
    style={[styles.toggle, shape, on ? { backgroundColor: colors.primaryContainer, borderColor: colors.primary } : { backgroundColor: glass.glass, borderColor: glass.glassBorder }, shapeMorph]}>
    {!plain && <SvgIcon shape={on ? iconShapes.check : iconShapes.plus} size={18} color={color} />}
    <Text variant="labelLarge" style={[styles.toggleLabel, { color, fontWeight: on ? '700' : '500' }, choiceLabel]}>{label}</Text>
  </StateLayerPressable>;
}

type Corners = ViewStyle;
const corners = (topLeft: boolean, topRight: boolean, bottomRight: boolean, bottomLeft: boolean, large: number = radius.input): Corners => ({
  borderTopLeftRadius: topLeft ? large : radius.groupInner, borderTopRightRadius: topRight ? large : radius.groupInner,
  borderBottomRightRadius: bottomRight ? large : radius.groupInner, borderBottomLeftRadius: bottomLeft ? large : radius.groupInner,
});
const boxColors = (colors: { onSurface: string; error: string; primary: string }, error: boolean, focused = false) =>
  ({ backgroundColor: withAlpha(colors.onSurface, 0.08), borderColor: error ? colors.error : focused ? colors.primary : 'transparent' });

function BoxText({ label, error, children }: { label: string; error: boolean; children: ReactNode }) {
  const { colors } = useTheme();
  return <View style={styles.text}>
    <Text variant="bodySmall" style={{ color: error ? colors.error : colors.onSurfaceVariant }}>{label}</Text>
    {children}
  </View>;
}

// − [number] +, the number still typeable; leaving it empty or at 0 restores the minimum, 1. The mouse wheel over the focused field
// steps too; the native listener is non-passive so the page does not scroll meanwhile.
function PaymentsBox({ value, payments, error, disabled, corners: shape, onChange }: { value: string; payments: number; error: boolean; disabled: boolean; corners: Corners; onChange: (value: string) => void }) {
  const { t } = useI18n();
  const { colors, fonts } = useTheme();
  const [focused, setFocused] = useState(false);
  const step = (delta: number) => onChange(String(Math.min(maxPromoAfter, Math.max(1, payments + delta))));
  const box = useRef<ComponentRef<typeof View>>(null);
  const latest = useRef(step);
  latest.current = step;
  useEffect(() => {
    const node = box.current as unknown as HTMLElement | null;
    if (!node) return;
    const onWheel = (event: WheelEvent) => {
      if (!node.contains(document.activeElement) || event.deltaY === 0) return;
      event.preventDefault();
      latest.current(event.deltaY < 0 ? 1 : -1);
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return () => node.removeEventListener('wheel', onWheel);
  }, []);
  const button = (label: string, shapeName: string, off: boolean, delta: number) =>
    <StateLayerPressable layerColor={colors.onSurface} radius={radius.pill} disabled={off} onPress={() => step(delta)} accessibilityRole="button" accessibilityLabel={label} style={styles.step}>
      <SvgIcon shape={shapeName} size={20} color={off ? colors.onSurfaceDisabled : colors.onSurface} />
    </StateLayerPressable>;
  return <View ref={box} style={[styles.box, boxColors(colors, error, focused), shape, shapeMorph]}>
    <BoxText label={t("Pagamenti")} error={error}>
      <View style={styles.stepper}>
        {button(t("Un pagamento in meno"), iconShapes.minus, disabled || payments <= 1, -1)}
        <NativeInput value={value} onChangeText={onChange} inputMode="numeric" maxLength={3} readOnly={disabled} aria-disabled={disabled} aria-invalid={error} accessibilityLabel={t("Pagamenti in promozione")}
          onFocus={() => setFocused(true)} onBlur={() => { setFocused(false); if (payments < 1) onChange('1'); }} style={[fonts.titleMedium as object, styles.value, styles.input, styles.count, { color: colors.onSurface }]} />
        {button(t("Un pagamento in più"), iconShapes.plus, disabled || payments >= maxPromoAfter, 1)}
      </View>
    </BoxText>
  </View>;
}

// The amount after the promotion, as wide as what is written. A press anywhere on the box goes to it.
function ThenBox({ value, error, disabled, corners: shape, onChange }: { value: string; error: boolean; disabled: boolean; corners: Corners; onChange: (value: string) => void }) {
  const { t, currencyName, currencyUnit, currencyDecimals, typedAmount } = useI18n();
  const { colors, fonts } = useTheme();
  const [focused, setFocused] = useState(false);
  const field = useRef<ComponentRef<typeof NativeInput>>(null);
  const type = useAmountText(value, onChange);
  return <View {...{ onClick: () => { if (!disabled) field.current?.focus(); } } as object} style={[styles.box, styles.typed, boxColors(colors, error, focused), shape, shapeMorph]}>
    <BoxText label={t("Poi")} error={error}>
      <View style={styles.amount}>
        <NativeInput ref={field} value={value} onChangeText={type} inputMode={currencyDecimals === 0 ? 'numeric' : 'decimal'} autoComplete="off" enterKeyHint="done" readOnly={disabled}
          aria-disabled={disabled} aria-invalid={error} accessibilityLabel={t("Importo dopo il periodo promozionale, in {p0}", { p0: currencyName })}
          placeholder={typedAmount(0)} placeholderTextColor={error ? colors.error : colors.onSurfaceVariant} onSubmitEditing={() => field.current?.blur()}
          onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} style={[fonts.titleMedium as object, styles.value, styles.input, styles.figures, { color: colors.onSurface, caretColor: colors.primary } as object]} />
        <Text aria-hidden variant="titleMedium" style={[styles.value, { color: value ? colors.onSurface : error ? colors.error : colors.onSurfaceVariant }]}>{`\u00a0${currencyUnit}`}</Text>
      </View>
    </BoxText>
  </View>;
}

const styles = StyleSheet.create({
  root: { paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
  row: { flexDirection: 'row', gap: groupGap },
  first: { paddingTop: spacing.sm },
  next: { paddingTop: groupGap },
  toggle: { flex: 1, minWidth: 0, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, padding: spacing.sm, borderWidth: 1 },
  toggleLabel: { flexShrink: 1, minWidth: 0, textAlign: 'center' },
  box: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm, paddingHorizontal: spacing.md + 2, borderWidth: 1 },
  text: { flex: 1, minWidth: 0 },
  value: { fontSize: 18, lineHeight: 28, fontWeight: '600', fontVariant: ['tabular-nums'] },
  // The buttons keep 48 dp: they reach into the padding, and the sign on the left lines up with the name.
  stepper: { flexDirection: 'row', alignItems: 'center', height: 28, marginLeft: -14, marginRight: -14 },
  step: { width: layout.minTouch, height: layout.minTouch, alignItems: 'center', justifyContent: 'center' },
  input: { padding: 0, borderWidth: 0, backgroundColor: 'transparent', outlineStyle: 'none' } as object,
  count: { width: 28, textAlign: 'center' },
  typed: { cursor: 'text' } as object,
  amount: { flexDirection: 'row', alignItems: 'center' },
  figures: { fieldSizing: 'content', minWidth: 10, maxWidth: '85%' } as object,
  helper: { paddingHorizontal: 0 },
  summary: { paddingTop: spacing.sm },
});
