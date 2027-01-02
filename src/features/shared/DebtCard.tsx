import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { Button } from '../../components/Button';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import type { SharedDebt, SyncedSharedGroup } from '../../domain/sharedExpense';
import { useI18n } from '../../i18n/I18nProvider';
import { personTints } from '../../theme/palette';
import { glassSurface } from '../../theme/theme';
import { radius, spacing } from '../../theme/tokens';
import { useSizeClass, useWindowWidth } from '../../theme/useSizeClass';
import { PersonCircle } from './PersonTile';
import { debtText, personName } from './sharedText';

// One debt of a group (26 December, chosen by the user among six drawings in place of a sentence with "Salda"): who pays, the amount on the
// way and who receives. The button says what happened and records the whole repayment. On phones it goes below, as wide as the card.
export function DebtCard({ group, debt, disabled, onSettle }: { group: SyncedSharedGroup; debt: SharedDebt; disabled: boolean; onSettle: () => void }) {
  const { t, formatAmount } = useI18n();
  const { colors } = useTheme();
  const width = useWindowWidth();
  const compact = useSizeClass() === 'compact';
  const text = debtText(group, debt, t, formatAmount);
  const circle = (id: string) => {
    // The colours of the group's editor, by position; the owner's takes the accent.
    const tint = personTints[Math.max(0, group.people.findIndex((p) => p.id === id)) % personTints.length]!;
    return <PersonCircle small person={id} name={personName(group, id, t)} background={id === group.self_id ? colors.primary : tint.background} label={id === group.self_id ? colors.onPrimary : tint.label} />;
  };
  // A short name ("Tu") keeps its width: beside a very long one it was broken in the middle. Only the long one wraps.
  const name = (id: string) => {
    const label = personName(group, id, t);
    return <Text variant="titleMedium" numberOfLines={2} style={[styles.name, label.length <= shortName && styles.whole]}>{label}</Text>;
  };
  const amount = <Text variant="titleLarge" numberOfLines={1} style={styles.amount}>{formatAmount(debt.amount_minor)}</Text>;
  // Long names or a large amount on a phone: the amount takes a line of its own, so that the names stay readable.
  const long = compact && (personName(group, debt.from, t) + personName(group, debt.to, t) + formatAmount(debt.amount_minor)).length * characterWidth > width - fixedWidth;
  const line = <View style={[styles.line, { borderColor: colors.outline }]} />;
  return <View role="listitem" style={[styles.card, compact && styles.stacked, glassSurface(colors)]}>
    <View role="img" aria-label={text} style={!compact && styles.grow}>
      <View style={styles.way}>
        {circle(debt.from)}{name(debt.from)}{line}{!long && <>{amount}{line}</>}
        <SvgIcon shape={iconShapes.arrowRight} size={18} color={colors.primary} />{name(debt.to)}{circle(debt.to)}
      </View>
      {long && <View style={styles.below}>{amount}</View>}
    </View>
    <Button mode="contained" disabled={disabled} onPress={onSettle} accessibilityLabel={t("Segna pagato: {p0}", { p0: text })} style={styles.button}
      icon={({ size, color }) => <SvgIcon shape={iconShapes.check} size={size} color={color} />}>{t("Segna pagato")}</Button>
  </View>;
}

// What a phone leaves to the names and the amount: the window less circles, arrow, shortest lines, gaps and margins; and a generous average character.
const fixedWidth = 226, characterWidth = 10.5;
// Two of these fit side by side on a phone 360 wide.
const shortName = 6;
const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, padding: spacing.md, borderRadius: radius.group },
  stacked: { flexDirection: 'column', alignItems: 'stretch', gap: spacing.md },
  way: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minWidth: 0 },
  grow: { flex: 1, minWidth: 0 },
  below: { alignItems: 'center', marginTop: spacing.xs },
  name: { flexShrink: 1, minWidth: 0 },
  whole: { flexShrink: 0 },
  line: { flex: 1, minWidth: spacing.sm, height: 0, borderTopWidth: 2, borderStyle: 'dashed' },
  amount: { flexShrink: 0, fontWeight: '600' },
  button: { borderRadius: radius.pill },
});
