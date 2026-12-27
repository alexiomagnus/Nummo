import { SectionLabel } from '../../components/ActionList';
import { EmptyNote } from '../../components/EmptyNote';
import { ActivityRow, ActivitySummary } from './ActivityDetail';
import { useI18n } from '../../i18n/I18nProvider';
import { dateTimeFormat } from '../../i18n/translate';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { Portal } from '../../components/Portal';
import { CategoryGlyph } from '../../components/CategoryGlyph';
import { ScreenLayer } from '../../components/ScreenLayer';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import type { Category } from '../../domain/category';
import type { Renewal } from '../../domain/history';
import { monthKind, type Month } from '../../domain/funds';
import { spacing } from '../../theme/tokens';

const dateFormat = (locale: string) => dateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

// The payments of the month chosen in the bar of Abbonamenti (4 December, on request: the "Prossimo mese" card moved under the bar and
// follows the month): `total` adds them all, due and still to come.
type Props = { renewals: readonly Renewal[]; categories: readonly Category[]; total: number; month: Month; today: string };

// Texts of the screen: the past month lists payments made, the others renewals.
function useMonthTexts({ renewals, month, today }: Pick<Props, 'renewals' | 'month' | 'today'>) {
  const { t, formatDate } = useI18n();
  const past = monthKind(month, today) === 'past';
  const n = renewals.length;
  const count = past ? (n === 1 ? t("1 pagamento") : t("{p0} pagamenti", { p0: n })) : (n === 1 ? t("1 rinnovo") : t("{p0} rinnovi", { p0: n }));
  return { empty: past ? t("Nessun pagamento.") : t("Nessun rinnovo in questo mese."), title: past ? t("Pagati nel mese") : t("Rinnovi del mese"), count, label: formatDate(`${month}-01`, { month: 'long', year: 'numeric' }) };
}

// Forecast, kept apart from the spending list: these payments have not happened yet, so they are not in the totals, the
// dashboard or the exports. Opened by the total of Abbonamenti (MonthSearchCard) on a screen of its own, sliding up from the bottom
// (23 November, on request), with the page's own colours. Always whole and closed with Back, with no drag.
export function RenewalsScreen({ onClose, ...props }: Props & { onClose: () => void }) {
  const { t } = useI18n();
  const { title } = useMonthTexts(props);
  return <Portal><ScreenLayer label={title} backLabel={t("Torna agli abbonamenti")} onBack={onClose} onEscape={onClose}>
    <RenewalsContent {...props} />
  </ScreenLayer></Portal>;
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
      {count}{' • '}{label}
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
  group: { gap: spacing.sm, marginBottom: spacing.lg },
});
