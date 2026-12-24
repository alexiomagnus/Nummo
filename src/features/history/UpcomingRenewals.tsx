import { SectionLabel } from '../../components/ActionList';
import { EmptyNote } from '../../components/EmptyNote';
import { ActivityRow, ActivitySummary } from './ActivityDetail';
import { useI18n } from '../../i18n/I18nProvider';
import { dateTimeFormat } from '../../i18n/translate';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Portal, Text, useTheme } from 'react-native-paper';
import { CategoryGlyph } from '../../components/CategoryGlyph';
import { ScreenLayer } from '../../components/ScreenLayer';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import type { Category } from '../../domain/category';
import type { Renewal } from '../../domain/history';
import { monthKind, type Month } from '../../domain/funds';
import { radius, spacing } from '../../theme/tokens';

const dateFormat = (locale: string) => dateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

// The payments of the month chosen in the bar of Abbonamenti (4 December, on request: the "Prossimo mese" card moved under the bar and
// follows the month): `total` adds them all, due and still to come.
type Props = { renewals: readonly Renewal[]; categories: readonly Category[]; total: number; month: Month; today: string };

// Texts of the card and of its screen: the past month lists payments made, the others renewals.
function useMonthTexts({ renewals, month, today }: Pick<Props, 'renewals' | 'month' | 'today'>) {
  const { t, formatDate } = useI18n();
  const past = monthKind(month, today) === 'past';
  const n = renewals.length;
  const count = past ? (n === 1 ? t("1 pagamento") : t("{p0} pagamenti", { p0: n })) : (n === 1 ? t("1 rinnovo") : t("{p0} rinnovi", { p0: n }));
  return { empty: past ? t("Nessun pagamento.") : t("Nessun rinnovo in questo mese."), title: past ? t("Pagati nel mese") : t("Rinnovi del mese"), count, label: formatDate(`${month}-01`, { month: 'long', year: 'numeric' }) };
}

// Forecast, kept apart from the spending list: these payments have not happened yet, so they are not in the totals, the
// dashboard or the exports. A prominent summary card; a tap opens the renewals on a screen of their own, sliding up from
// the bottom (23 November, on request: in place of the list opened inside the card).
const cardId = 'upcoming-renewals-card';

export function UpcomingRenewals({ renewals, categories, total, month, today }: Props) {
  const { t, formatAmount } = useI18n();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const { title, count, label } = useMonthTexts({ renewals, month, today });
  const tone = { color: colors.onPrimaryContainer };
  return (
    <View nativeID={cardId} style={[styles.card, { backgroundColor: colors.primaryContainer }]}>
      <StateLayerPressable onPress={() => setOpen(true)} layerColor={colors.onPrimaryContainer} radius={radius.group}
        accessibilityRole="button" aria-haspopup="dialog" accessibilityLabel={`${title}: ${formatAmount(total)}, ${count}, ${label}`}
        style={styles.header}>
        <View style={[styles.tile, { backgroundColor: colors.primary }]}>
          <SvgIcon shape={iconShapes.calendar} size={26} color={colors.onPrimary} />
        </View>
        <View style={styles.text}>
          <Text variant="titleMedium" style={[tone, styles.strong]}>{title}</Text>
          {/* The number of payments beside the amount, quieter (user's request, 29 November). */}
          <View style={styles.amountRow}>
            <Text variant="headlineSmall" style={[tone, styles.amount, styles.strong]}>{formatAmount(total)}</Text>
            <Text variant="bodyMedium" numberOfLines={1} style={[tone, styles.count]}>{'|\u2002'}{count}</Text>
          </View>
        </View>
        <SvgIcon shape={iconShapes.chevronRight} size={24} color={colors.onPrimaryContainer} />
      </StateLayerPressable>
      {/* The page's own colours, like every other screen (user's request, 24 November; the card's colour from the 23rd), with the
          summary in the card's colour. On phones it is dragged like the details (whole, peek, closed) and has no Back button (user's
          request, 24 November). */}
      {open && <Portal><ScreenLayer label={title} backLabel={t("Torna agli abbonamenti")}
        onBack={() => setOpen(false)} onEscape={() => setOpen(false)}>
        <RenewalsContent renewals={renewals} categories={categories} total={total} month={month} today={today} />
      </ScreenLayer></Portal>}
    </View>
  );
}

function RenewalsContent({ renewals, categories, total, month, today }: Props) {
  const { t, locale, formatAmount } = useI18n();
  const { title, count, label, empty } = useMonthTexts({ renewals, month, today });
  const { colors } = useTheme();
  const muted = { color: colors.onSurfaceVariant };
  const groups = [
    { title: t("Pagamenti effettuati"), icon: iconShapes.receipt, items: renewals.filter(({ occurrence }) => occurrence.date <= today) },
    { title: t("Prossimi rinnovi"), icon: iconShapes.calendar, items: renewals.filter(({ occurrence }) => occurrence.date > today) },
  ];
  return <>
    <ActivitySummary icon={iconShapes.calendar} title={title} amount={formatAmount(total)}>
      {count}{'\u2002|\u2002'}{label}
    </ActivitySummary>
    {renewals.length === 0 && <EmptyNote icon={iconShapes.receipt} title={empty} />}
    {groups.filter(({ items }) => items.length > 0).map(({ title: groupTitle, icon, items }) => (
      <View key={groupTitle} style={styles.group}>
        <SectionLabel label={groupTitle} icon={icon} />
        <View {...{ dataSet: { glassGroup: 'true' } }}><View role="list" aria-label={groupTitle}>
          {items.map(({ occurrence, previous }) => {
            const category = categories.find((c) => c.id === occurrence.category_id);
            const changed = occurrence.amount_minor !== previous;
            const details = [dateFormat(locale).format(new Date(`${occurrence.date}T00:00:00Z`)),
              changed && t("da {p0}", { p0: formatAmount(previous) })].filter(Boolean).join(' • ');
            return (
              <ActivityRow key={occurrence.key} title={occurrence.description} amount={formatAmount(occurrence.amount_minor)}
                icon={category?.icon ? <CategoryGlyph icon={category.icon} size={24} color={colors.onSurfaceVariant} />
                  : <SvgIcon shape={iconShapes.tag} size={24} color={colors.onSurfaceVariant} />}>
                <Text variant="bodyMedium" style={muted}>{details}</Text>
              </ActivityRow>
            );
          })}
        </View></View>
      </View>
    ))}
  </>;
}

const styles = StyleSheet.create({
  // Same footprint as a subscription row (ListRow outlined: radius, side padding, height with the status badge).
  card: { borderRadius: radius.group },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 80, paddingVertical: spacing.xs, paddingHorizontal: spacing.md },
  tile: { width: 44, height: 44, borderRadius: radius.control, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, minWidth: 0 },
  amount: { fontVariant: ['tabular-nums'] },
  strong: { fontWeight: '600' },
  amountRow: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', columnGap: spacing.sm },
  count: { flexShrink: 1, opacity: 0.7 },
  group: { gap: spacing.sm, marginBottom: spacing.lg },
});
