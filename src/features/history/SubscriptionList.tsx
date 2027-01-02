import { SearchField } from '../../components/TextField';
import { useI18n } from '../../i18n/I18nProvider';
import { useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { HelperText, Text, useTheme } from 'react-native-paper';
import { Reveal } from '../../components/Reveal';
import { QuietToggle } from '../../components/ActionList';
import { EmptyHistoryResults, FiltersPanel } from './FiltersButton';
import { ListRow, listRowStyles } from '../../components/ListRow';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import type { Category } from '../../domain/category';
import { clipToLength, searchPolicy } from '../../domain/policy';
import { searchSubscriptions, sortSubscriptions, subscriptionSortLabels, subscriptionSortOptions, type SubscriptionSort, type SubscriptionSummary, type Renewal } from '../../domain/history';
import { MenuSelect } from '../../components/MenuSelect';
import { CategoryGlyph } from '../../components/CategoryGlyph';
import { recurrenceLabels } from '../../domain/recurrence';
import { statusLabels, type SubscriptionStatus } from '../../domain/subscription';
import { MonthSearchCard } from './MonthSearchCard';
import { RenewalsScreen } from './UpcomingRenewals';
import type { Month } from '../../domain/funds';
import { groupGap, radius, spacing } from '../../theme/tokens';

type Props = {
  subscriptions: readonly SubscriptionSummary[];
  categories: readonly Category[];
  error: string | null;
  // Merchant name of each series (by expense ID), for the search.
  merchantNames?: ReadonlyMap<string, string>;
  // Shown instead of "Nessun abbonamento." when the list is empty because of the fund filter (source text, translated here).
  emptyLabel?: string;
  // Opens the subscription's detail screen (SubscriptionDetail, drawn by the workspace above the list), where its actions are.
  onOpen: (expenseId: string) => void;
  // The page's "Fondo" filter on phones, in the "Filtri" panel beside the search (28 November, on request, as in Spese); `fundFiltered` =
  // a fund is chosen. Undefined elsewhere: the page draws Fondo above the list.
  fundFilter?: ReactNode;
  fundFiltered?: boolean;
  monthLimits: { first: Month; last: Month };
  // Category filter, kept by the page because it also narrows the month's renewals (as Fondo does): an ID or `allCategories`.
  categoryFilter: string;
  onCategoryFilter: (value: string) => void;
  // Month of the card at the top (kept separately from Spese) and today's date.
  month: Month; onMonth: (month: Month) => void; today: string;
  // The payments of that month and what they add up to: the total opens them on a screen of their own.
  renewals: readonly Renewal[]; renewalsTotal: number;
  // Puts the page's Fondo filter back to "Tutti" (for "Azzera filtri" of the panel).
  onResetFund?: () => void;
  // Settings → Nascondi: false hides the "Annullati" section (the data stays).
  showCancelled?: boolean;
};

export const allCategories = 'all';

const dateFormat = (locale: string) => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

// DOM id of the element around each card: the origin and the destination of the detail's transform.
export const subscriptionCardId = (id: string) => `subscription-card-${id}`;

export function StatusBadge({ status, inTrial = false }: { status: SubscriptionStatus; inTrial?: boolean }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  // Three distinct tones, always with the text label (colour is never the only cue).
  const tone = status === 'active' ? { backgroundColor: colors.secondaryContainer, color: colors.onSecondaryContainer }
    : { backgroundColor: colors.surfaceVariant, color: colors.onSurfaceVariant };
  return (
    <View style={[styles.badge, { backgroundColor: tone.backgroundColor }]}>
      <SvgIcon shape={status === 'active' ? iconShapes.check : iconShapes.close} size={14} color={tone.color} />
      <Text variant="labelMedium" style={{ color: tone.color }}>{inTrial ? t('In prova gratuita') : t(statusLabels[status])}</Text>
    </View>
  );
}

export function SubscriptionList({ subscriptions: allSeries, categories, error, merchantNames, emptyLabel, onOpen, fundFilter, fundFiltered = false, monthLimits, categoryFilter, onCategoryFilter, month, onMonth, today, renewals, renewalsTotal, onResetFund, showCancelled: cancelledAllowed = true }: Props) {
  const { t, locale } = useI18n();
  const { colors } = useTheme();
  const dates = useMemo(() => dateFormat(locale), [locale]);
  const formatDate = (date: string) => dates.format(new Date(`${date}T00:00:00Z`));
  const categoryById = useMemo(() => new Map(categories.map((category) => [category.id, category])), [categories]);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SubscriptionSort>('renewal');
  const [renewalsOpen, setRenewalsOpen] = useState(false);
  const [showCancelled, setShowCancelled] = useState(false);
  const found = useMemo(() => sortSubscriptions(searchSubscriptions(allSeries, query, merchantNames), sort), [allSeries, query, sort, merchantNames]);
  // Cancelled series wait in their own collapsed section (29 November, on request), so a new subscription with the same name
  // does not appear twice among the active ones.
  const subscriptions = useMemo(() => found.filter((item) => item.status === 'active'), [found]);
  const cancelled = useMemo(() => found.filter((item) => item.status !== 'active'), [found]);
  const sortIcons: Record<SubscriptionSort, string> = { renewal: iconShapes.sortNewest, 'amount-desc': iconShapes.sortAmountHigh, 'amount-asc': iconShapes.sortAmountLow, name: iconShapes.sort };
  // The same choices as rows of one group (the "Filtri" panel of the phones, 4 December, on request).
  const categoryRow = (
    <MenuSelect panel whole search={t("Cerca categoria")} label={t("Categoria")} icon={iconShapes.tag} value={categoryFilter} onChange={onCategoryFilter} row={{ title: t("Categoria"), icon: iconShapes.tag, useOptionIcon: true, changed: categoryFilter !== allCategories }}
      options={[{ value: allCategories, label: t("Tutte"), icon: <SvgIcon shape={iconShapes.tag} size={20} color={colors.onSurfaceVariant} /> },
        ...categories.map((category) => ({ value: category.id, label: category.label, icon: category.icon ? <CategoryGlyph icon={category.icon} size={20} /> : undefined }))]} />
  );
  const sortRow = (
    <MenuSelect panel label={t("Ordina")} icon={iconShapes.sort} value={sort} onChange={setSort} row={{ title: t("Ordina"), icon: iconShapes.sort, useOptionIcon: true, changed: sort !== 'renewal' }}
      options={subscriptionSortOptions.map((value) => ({ value, label: t(subscriptionSortLabels[value]), icon: <SvgIcon shape={sortIcons[value]} size={20} color={colors.onSurfaceVariant} /> }))} />
  );
  const searchField = (
    <SearchField plain label={t("Cerca per nome o esercente")} shortLabel={[t("Nome o esercente"), t("Cerca")]} value={query} style={styles.grow} onChange={(value) => setQuery(clipToLength(value, searchPolicy.maxQueryLength))} />
  );
  // With the filter in the panel it must stay reachable when the fund leaves no subscription: an empty list still draws the button.
  const activeFilters = (fundFiltered ? 1 : 0) + (categoryFilter !== allCategories ? 1 : 0) + (sort !== 'renewal' ? 1 : 0);
  const filtersBar = <FiltersPanel joined active={activeFilters} card={(button, open) => <MonthSearchCard open={open} renewals month={month} onMonth={onMonth} first={monthLimits.first} last={monthLimits.last} today={today}
    total={renewalsTotal} onOpen={() => setRenewalsOpen(true)}>{searchField}{button}</MonthSearchCard>}
    onReset={() => { onCategoryFilter(allCategories); setSort('renewal'); onResetFund?.(); }}>
    {fundFilter}{categoryRow}{sortRow}
  </FiltersPanel>;
  // Without a subscription there is nothing to add up, search or filter (1 January 2027, on request).
  const bare = allSeries.length === 0 && renewals.length === 0 && activeFilters === 0 && query === '';
  return (
    <View style={styles.root}>
      {!bare && filtersBar}
      {renewalsOpen && <RenewalsScreen renewals={renewals} categories={categories} total={renewalsTotal} month={month} today={today} onClose={() => setRenewalsOpen(false)} />}
      {error && <HelperText type="error" accessibilityRole="alert">{t(error)}</HelperText>}
      {subscriptions.length === 0 ? allSeries.length > 0 && found.length === 0
        ? <EmptyHistoryResults search message={t("Nessun abbonamento corrisponde alla ricerca.")} hint={t("Prova con altre parole o cambia i filtri.")} />
        : <EmptyHistoryResults message={t(allSeries.length === 0 ? emptyLabel ?? "Nessun abbonamento." : "Nessun abbonamento attivo.")}
          hint={t(allSeries.length === 0 && emptyLabel ? "Cambia i filtri o registra un nuovo abbonamento." : "Per aggiungerne uno, usa Abbonamento in Nuova spesa.")} /> : <View role="list">
        {subscriptions.map((summary) => (
          <SubscriptionRow key={summary.entry.id} summary={summary} category={categoryById.get(summary.entry.category_id ?? '')}
            formatDate={formatDate} onOpen={onOpen} />
        ))}
      </View>}
      {cancelledAllowed && cancelled.length > 0 && <View style={styles.cancelled}>
        <QuietToggle open={showCancelled} title={t("Annullati ({p0})", { p0: cancelled.length })} onPress={() => setShowCancelled(!showCancelled)} />
        {showCancelled && <Reveal role="list" accessibilityLabel={t("Annullati")}>
          {cancelled.map((summary) => (
            <SubscriptionRow key={summary.entry.id} summary={summary} category={categoryById.get(summary.entry.category_id ?? '')}
              formatDate={formatDate} onOpen={onOpen} />
          ))}
        </Reveal>}
      </View>}
    </View>
  );
}

// Same card as the expense list (issue #6): amount right-aligned, status badge under the name, a chevron pointing right. A tap
// opens the detail screen (23 November, on request: it replaced the details opened inside the card, with the actions).
function SubscriptionRow({ summary, category, formatDate, onOpen }: {
  summary: SubscriptionSummary; category?: Category; formatDate: (date: string) => string; onOpen: (expenseId: string) => void;
}) {
  const { t, formatAmount } = useI18n();
  const { colors } = useTheme();
  const { entry, status, inTrial, amount_minor, frequency: inForce } = summary;
  const since = entry.status_changes?.[entry.status_changes.length - 1]?.date;
  const frequency = inForce ? t(recurrenceLabels[inForce]) : '';
  // The next payment is in the detail screen (26 December, on request); a cancelled series keeps its date.
  const when = status !== 'active' && since ? t("Annullato dal {p0}", { p0: formatDate(since) }) : '';
  const subtitle = [frequency, when].filter(Boolean).join(' • ');
  return (
      <ListRow nativeID={subscriptionCardId(entry.id)} outlined dense opens icon={category?.icon ?? null} title={entry.description} subtitle={subtitle}
        meta={<View style={styles.meta}><StatusBadge status={status} inTrial={inTrial} /></View>}
        pressLabel={t("Apri i dettagli di {p0}, {p1}", { p0: entry.description, p1: [inTrial ? t('In prova gratuita') : t(statusLabels[status]), frequency, when].filter(Boolean).join(', ') })}
        onPress={() => onOpen(entry.id)}
        trailing={<Text variant="titleMedium" style={[listRowStyles.amount, styles.rowAmount, status !== 'active' && { color: colors.onSurfaceVariant }]}>{formatAmount(amount_minor)}</Text>} />
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.lg },
  // As the archived lists: the rows right under the toggle, three points apart.
  cancelled: { gap: groupGap },
  grow: { flex: 1, minWidth: 0 },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm, paddingVertical: 2 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, alignSelf: 'flex-start', borderRadius: radius.pill,
    paddingHorizontal: spacing.sm, paddingVertical: 2 },
  rowAmount: { minWidth: 80, textAlign: 'right' },
});
