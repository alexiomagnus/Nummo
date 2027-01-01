import { StyleSheet, View, type ViewStyle } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import type { BudgetState } from '../../domain/funds';
import { useI18n } from '../../i18n/I18nProvider';
import { transition } from '../../theme/motion';
import { warningColor } from '../../theme/theme';
import { radius, spacing } from '../../theme/tokens';

const fillTransition = transition(['transform', 'background-color'], 400);

// Budget usage: spending and sent transfers against the month's limit. The state is always written (never colour alone); amber close to the limit. Over it
// the bar is everything used, cut where the budget ends: only what is beyond takes the error colour (29 December, on request, chosen
// among six drawings). Nothing is blocked. The fill scales with transform (no layout animation).
export function BudgetMeter({ used, budget, state, forecast, label }: { used: number; budget: number; state: BudgetState; forecast?: boolean; label: string }) {
  const { t, formatAmount } = useI18n();
  const { colors } = useTheme();
  const share = budget > 0 ? Math.min(used / budget, 1) : 1;
  const remaining = budget - used;
  const color = state === 'near' || state === 'reached' ? warningColor(colors) : colors.primary;
  const status = state === 'over' ? t("Budget superato di {p0}", { p0: formatAmount(-remaining) })
    : state === 'reached' ? t("Budget raggiunto")
    : state === 'near' ? t("Vicino al limite: restano {p0}", { p0: formatAmount(remaining) })
    : t("Restano {p0}", { p0: formatAmount(remaining) });
  const summary = forecast ? t("Previsti {p0} di {p1}", { p0: formatAmount(used), p1: formatAmount(budget) })
    : t("Usati {p0} di {p1}", { p0: formatAmount(used), p1: formatAmount(budget) });
  const meter = { role: 'progressbar', 'aria-label': `${label}: ${summary}. ${status}`, 'aria-valuemin': 0, 'aria-valuemax': budget, 'aria-valuenow': Math.min(used, budget) } as const;
  if (state === 'over') return (
    <View style={styles.root}>
      <View {...meter} style={styles.cut}>
        <View style={[styles.within, { flexGrow: budget, backgroundColor: colors.primary }]} />
        <View style={[styles.beyond, { flexGrow: -remaining, backgroundColor: colors.error }]} />
      </View>
      <View style={styles.text} aria-hidden>
        <Text variant="bodyMedium" style={[styles.number, { color: colors.onSurfaceVariant }]}>{t("Budget {p0}", { p0: formatAmount(budget) })}</Text>
        <Text variant="labelLarge" style={[styles.number, styles.excess, { color: colors.error }]}>{t("+{p0} oltre", { p0: formatAmount(-remaining) })}</Text>
      </View>
    </View>
  );
  return (
    <View style={styles.root}>
      <View {...meter} style={[styles.track, { backgroundColor: colors.surfaceVariant }]}>
        <View style={[styles.fill, { backgroundColor: color, transform: [{ scaleX: share }] } as ViewStyle, fillTransition]} />
      </View>
      <View style={styles.text} aria-hidden>
        <Text variant="bodyMedium" style={[styles.number, { color: colors.onSurfaceVariant }]}>{summary}</Text>
        <View style={styles.status}>
          {state !== 'ok' && <SvgIcon shape={iconShapes.alert} size={16} color={color} />}
          <Text variant="labelLarge" style={[styles.number, { color: colors.onSurface }]}>{status}</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.xs },
  track: { height: 8, borderRadius: radius.pill, overflow: 'hidden' },
  fill: { height: '100%', width: '100%', borderRadius: radius.pill, transformOrigin: 'left center' } as ViewStyle,
  // As tall as the part beyond the limit. Outer corners at half the height: with `pill` the browser scales the inner ones to nothing.
  cut: { height: 12, flexDirection: 'row', alignItems: 'center', gap: 3 },
  within: { height: 8, flexBasis: 0, borderRadius: 3, borderTopLeftRadius: 4, borderBottomLeftRadius: 4 },
  // Seen however small.
  beyond: { height: 12, flexBasis: 0, minWidth: 8, borderRadius: 3, borderTopRightRadius: 6, borderBottomRightRadius: 6 },
  excess: { fontWeight: '700', marginLeft: 'auto' },
  text: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: spacing.sm },
  status: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  number: { fontVariant: ['tabular-nums'] },
});
