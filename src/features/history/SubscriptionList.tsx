import { listJumpRowCount } from '../../components/ListJump';
import { useI18n } from '../../i18n/I18nProvider';
import { useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { HelperText, Text, TextInput, useTheme } from 'react-native-paper';
import { Reveal } from '../../components/Reveal';
import { ListGroup, QuietToggle } from '../../components/ActionList';
import { FilterSummary, FiltersButton, ResetFiltersButton, SearchCard, filtersStyles } from './FiltersButton';
import { ListRow, listRowStyles } from '../../components/ListRow';
import { leadingIcon } from '../../components/FieldIcon';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import type { Category } from '../../domain/category';
import { clipToLength, searchPolicy } from '../../domain/policy';
import { searchSubscriptions, sortSubscriptions, subscriptionSortLabels, subscriptionSortOptions, type SubscriptionSort, type SubscriptionSummary } from '../../domain/history';
import { MenuSelect } from '../../components/MenuSelect';
import { CategoryGlyph } from '../../components/CategoryGlyph';
import { recurrenceLabels } from '../../domain/recurrence';
import { statusLabels, type SubscriptionStatus } from '../../domain/subscription';
import { MonthBar } from './MonthBar';
import { monthRange } from '../../domain/monthSpending';
import type { Month } from '../../domain/funds';
import { groupGap, inputOutline, radius, spacing } from '../../theme/tokens';

type Props = {
  subscriptions: readonly SubscriptionSummary[];
  categories: readonly Category[];
  error: string | null;
  // Shown instead of «Nessun abbonamento.» when the list is empty because of the fund filter (source text, translated here).
  emptyLabel?: string;
  // Opens the subscription's detail screen (SubscriptionDetail, drawn by the workspace above the list), where its actions are.
  onOpen: (expenseId: string) => void;
  // The page's «Fondo» filter on phones, in the «Filtri» panel beside the search (28 November, on request, as in Spese); `fundLabel` =
  // a fund is chosen. Undefined elsewhere: the page draws Fondo above the list.
  fundFilter?: ReactNode;
  fundLabel?: string;
  hasSubscriptions: boolean;
  // Category filter, kept by the page because it also narrows the month's renewals card (as Fondo does): an ID or `allCategories`.
  categoryFilter: string;
  onCategoryFilter: (value: string) => void;
  // Month of the «< mese >» bar (kept separately from Spese) and today's date: the card under the month bar adds up that month's payments.
  month: Month; onMonth: (month: Month) => void; today: string;
  // The month's renewals card, drawn under the bar (4 December, on request).
  monthCard?: ReactNode;
  // Puts the page's Fondo filter back to «Tutti i fondi» (for «Azzera filtri» of the panel).
  onResetFund?: () => void;
  // Settings → Funzionalità: false hides the «Annullati» section (the data stays).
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

export function SubscriptionList({ subscriptions: allSeries, categories, error, emptyLabel, onOpen, fundFilter, fundLabel, hasSubscriptions, categoryFilter, onCategoryFilter, month, onMonth, today, monthCard, onResetFund, showCancelled: cancelledAllowed = true }: Props) {
  const { t, locale } = useI18n();
  const { colors } = useTheme();
  const dates = useMemo(() => dateFormat(locale), [locale]);
  const formatDate = (date: string) => dates.format(new Date(`${date}T00:00:00Z`));
  const categoryById = useMemo(() => new Map(categories.map((category) => [category.id, category])), [categories]);
  const [query, setQuery] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [sort, setSort] = useState<SubscriptionSort>('renewal');
  const [showCancelled, setShowCancelled] = useState(false);
  const found = useMemo(() => sortSubscriptions(searchSubscriptions(allSeries, query), sort), [allSeries, query, sort]);
  // Cancelled series wait in their own collapsed section (30 November, on request), so a new subscription with the same name
  // does not appear twice among the active ones.
  const subscriptions = useMemo(() => found.filter((item) => item.status === 'active'), [found]);
  const cancelled = useMemo(() => found.filter((item) => item.status !== 'active'), [found]);
  const sortIcons: Record<SubscriptionSort, string> = { renewal: iconShapes.sortNewest, 'amount-desc': iconShapes.sortAmountHigh, 'amount-asc': iconShapes.sortAmountLow, name: iconShapes.sort };
  const sortSelect = (
    <MenuSelect panel iconOnPhones label={t("Ordina")} icon={iconShapes.sort} value={sort} onChange={setSort} style={styles.select}
      options={subscriptionSortOptions.map((value) => ({ value, label: t(subscriptionSortLabels[value]), icon: <SvgIcon shape={sortIcons[value]} size={20} color={colors.onSurfaceVariant} /> }))} />
  );
  const categorySelect = (
    <MenuSelect panel whole iconOnPhones label={t("Categoria")} icon={iconShapes.tag} value={categoryFilter} onChange={onCategoryFilter} style={styles.select}
      options={[{ value: allCategories, label: t("Tutte le categorie"), icon: <SvgIcon shape={iconShapes.tag} size={20} color={colors.onSurfaceVariant} /> },
        ...categories.map((category) => ({ value: category.id, label: category.label, icon: category.icon ? <CategoryGlyph icon={category.icon} size={20} /> : undefined }))]} />
  );
  // The same choices as rows of one group (the «Filtri» panel of the phones, 4 December, on request).
  const categoryRow = (
    <MenuSelect panel whole label={t("Categoria")} icon={iconShapes.tag} value={categoryFilter} onChange={onCategoryFilter} row={{ title: t("Categoria"), icon: iconShapes.tag }}
      options={[{ value: allCategories, label: t("Tutte le categorie"), icon: <SvgIcon shape={iconShapes.tag} size={20} color={colors.onSurfaceVariant} /> },
        ...categories.map((category) => ({ value: category.id, label: category.label, icon: category.icon ? <CategoryGlyph icon={category.icon} size={20} /> : undefined }))]} />
  );
  const sortRow = (
    <MenuSelect panel label={t("Ordina")} icon={iconShapes.sort} value={sort} onChange={setSort} row={{ title: t("Ordina"), icon: iconShapes.sort }}
      options={subscriptionSortOptions.map((value) => ({ value, label: t(subscriptionSortLabels[value]), icon: <SvgIcon shape={sortIcons[value]} size={20} color={colors.onSurfaceVariant} /> }))} />
  );
  const entries = useMemo(() => allSeries.map((summary) => summary.entry), [allSeries]);
  const range = useMemo(() => monthRange(entries, today, true), [entries, today]);
  const monthSection = (
    <><MonthBar month={month} onMonth={onMonth} first={range.first} last={range.last} today={today} />{monthCard}</>
  );
  const panel = fundFilter !== undefined;
  const searchField = (
    <TextInput outlineStyle={inputOutline} label={t("Cerca per nome")} accessibilityLabel={t("Cerca per nome")} mode="outlined" value={query}
        onChangeText={(value) => setQuery(clipToLength(value, searchPolicy.maxQueryLength))} autoCorrect={false} style={panel ? styles.grow : undefined} left={leadingIcon(iconShapes.search)}
        right={query ? <TextInput.Icon accessibilityLabel={t("Cancella ricerca")} onPress={() => setQuery('')}
          icon={({ size, color }) => <SvgIcon shape={iconShapes.close} size={size} color={color} />} /> : undefined} />
  );
  // With the filter in the panel it must stay reachable when the fund leaves no subscription: an empty list still draws the button.
  const activeFilters = (fundLabel !== undefined ? 1 : 0) + (categoryFilter !== allCategories ? 1 : 0) + (sort !== 'renewal' ? 1 : 0);
  const filterSummary = <FilterSummary entries={[
    [t("Fondo"), fundLabel, iconShapes.wallet],
    [t("Categoria"), categoryFilter === allCategories ? undefined : categoryById.get(categoryFilter)?.label, iconShapes.tag],
    [t("Ordina"), sort === 'renewal' ? undefined : t(subscriptionSortLabels[sort]), iconShapes.sort],
  ]} />;
  const filtersBar = hasSubscriptions && panel && <>
    <SearchCard><View style={filtersStyles.row}>
      {allSeries.length > 0 || query ? searchField : <View style={styles.grow} />}
      <FiltersButton active={activeFilters} open={filtersOpen} onToggle={() => setFiltersOpen((open) => !open)} />
    </View>{filterSummary}</SearchCard>
    {filtersOpen && <Reveal><ListGroup>{fundFilter}{categoryRow}{sortRow}</ListGroup>
      <ResetFiltersButton active={activeFilters} onReset={() => { onCategoryFilter(allCategories); setSort('renewal'); onResetFund?.(); }} />
    </Reveal>}
  </>;
  if (allSeries.length === 0 && categoryFilter === allCategories) {
    return <View style={styles.root}>
      {monthSection}
      {filtersBar}
      {error && <HelperText type="error" accessibilityRole="alert">{t(error)}</HelperText>}
      <Text variant="bodyLarge" style={{ color: colors.onSurfaceVariant }}>{t(emptyLabel ?? "Nessun abbonamento.")}</Text>
    </View>;
  }
  return (
    <View style={styles.root}>
      {monthSection}
      {hasSubscriptions && (panel ? filtersBar : <SearchCard><View style={styles.toolbar}><View style={styles.searchBox}>{searchField}</View><View style={styles.selects}>{sortSelect}{categorySelect}</View></View>{filterSummary}</SearchCard>)}
      {error && <HelperText type="error" accessibilityRole="alert">{t(error)}</HelperText>}
      {subscriptions.length === 0 && <Text variant="bodyLarge" style={{ color: colors.onSurfaceVariant }}>{allSeries.length === 0 ? t(emptyLabel ?? "Nessun abbonamento.")
        : found.length > 0 ? t("Nessun abbonamento attivo.") : t("Nessun abbonamento corrisponde alla ricerca.")}</Text>}
      <View role="list">
        {subscriptions.map((summary, index) => (
          <SubscriptionRow jumpThreshold={index === listJumpRowCount - 1} key={summary.entry.id} summary={summary} category={categoryById.get(summary.entry.category_id ?? '')}
            formatDate={formatDate} onOpen={onOpen} />
        ))}
      </View>
      {cancelledAllowed && cancelled.length > 0 && <View style={styles.cancelled}>
        <QuietToggle open={showCancelled} title={t("Annullati ({p0})", { p0: cancelled.length })} onPress={() => setShowCancelled(!showCancelled)} />
        {showCancelled && <Reveal role="list" accessibilityLabel={t("Annullati")}>
          {cancelled.map((summary, index) => (
            <SubscriptionRow jumpThreshold={subscriptions.length + index === listJumpRowCount - 1} key={summary.entry.id} summary={summary} category={categoryById.get(summary.entry.category_id ?? '')}
              formatDate={formatDate} onOpen={onOpen} />
          ))}
        </Reveal>}
      </View>}
    </View>
  );
}

// Same card as the expense list (issue #6): amount right-aligned, status badge under the name, a chevron pointing right. A tap
// opens the detail screen (23 November, on request: it replaced the details opened inside the card, with the actions).
function SubscriptionRow({ jumpThreshold, summary, category, formatDate, onOpen }: {
  jumpThreshold: boolean; summary: SubscriptionSummary; category?: Category; formatDate: (date: string) => string; onOpen: (expenseId: string) => void;
}) {
  const { t, formatAmount } = useI18n();
  const { colors } = useTheme();
  const { entry, status, inTrial, amount_minor, frequency: inForce, next } = summary;
  const since = entry.status_changes?.[entry.status_changes.length - 1]?.date;
  const frequency = inForce ? t(recurrenceLabels[inForce]) : '';
  const when = status === 'active' ? (next ? t(inTrial ? 'Primo pagamento {p0}' : 'Prossimo rinnovo {p0}', { p0: formatDate(next.date) }) : '')
    : since ? t("Annullato dal {p0}", { p0: formatDate(since) }) : '';
  // « | » with an en space on each side (about twice a normal space): a little more room between the two facts (22 November).
  const subtitle = [frequency, when].filter(Boolean).join('\u2002|\u2002');
  return (
      <ListRow jumpThreshold={jumpThreshold} nativeID={subscriptionCardId(entry.id)} outlined dense opens icon={category?.icon ?? null} title={entry.description} subtitle={subtitle}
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
  // As the toolbar of Spese: the search and the selectors in one row, wrapping when space runs out.
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', gap: spacing.md },
  searchBox: { flexGrow: 2, flexBasis: 240, minWidth: 0 },
  selects: { flexGrow: 3, flexBasis: 480, flexDirection: 'row', gap: spacing.md, minWidth: 0 },
  select: { flex: 1, minWidth: 0 },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm, paddingVertical: 2 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, alignSelf: 'flex-start', borderRadius: radius.pill,
    paddingHorizontal: spacing.sm, paddingVertical: 2 },
  rowAmount: { minWidth: 80, textAlign: 'right' },
});
