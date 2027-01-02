import { SearchField } from '../../components/TextField';
import { useI18n } from '../../i18n/I18nProvider';
import { memo, useCallback, useDeferredValue, useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { HelperText, Text, useTheme } from 'react-native-paper';
import { Button } from '../../components/Button';
import type { Category } from '../../domain/category';
import { clipToLength, searchPolicy } from '../../domain/policy';
import { searchAndSort, sortLabels, sortOptions, type Occurrence, type SortOption } from '../../domain/history';
import { MenuSelect } from '../../components/MenuSelect';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { TipNote } from '../../components/TipNote';
import { EmptyHistoryResults, FiltersPanel } from './FiltersButton';
import { ListRow, listRowStyles } from '../../components/ListRow';
import { WindowedList } from '../../components/WindowedList';
import { CategoryGlyph } from '../../components/CategoryGlyph';
import { radius, spacing } from '../../theme/tokens';
import { expenseMonths, recentMonths } from './expenseMonths';
import { MonthRecap } from './MonthRecap';
import { expenseCardId } from './ExpenseDetail';
import { MonthSearchCard, type CardRange } from './MonthSearchCard';
import { useDayName } from './useDayName';
import { monthOf, type Month } from '../../domain/funds';
import { dayInMonth, expensePeriodLabels, expensePeriods, periodSpan, stepPeriod, type ExpensePeriod } from '../../domain/expensePeriod';

type Props = {
  occurrences: readonly Occurrence[];
  categories: readonly Category[];
  error: string | null;
  // Opens the expense's detail screen (ExpenseDetail, drawn by the workspace above the list).
  onOpen?: (expenseId: string) => void;
  // The payments of the subscriptions are in the list too (1 January 2027, on request: the same total as Analisi); one opens its series.
  onOpenSeries?: (expenseId: string) => void;
  // Expenses that registered a shopping list → the products bought (marked "Lista spesa", listed in the details).
  listItems?: ReadonlyMap<string, readonly string[]>;
  // Merchant name of each expense (by expense ID); expenses without one have no entry.
  merchantNames?: ReadonlyMap<string, string>;
  // Expenses written on this device and not yet confirmed by the server (Advanced mode, offline): "In attesa di invio".
  pendingIds?: ReadonlySet<string>;
  // Shares of shared expenses: "Condivisa".
  sharedIds?: ReadonlySet<string>;
  // Of an expense made on a trip, or paid in another currency: "Londra · 24,00 £".
  tripNotes?: ReadonlyMap<string, string>;
  // The page's "Fondo" filter, handed over so that on phones it lives in the "Filtri" panel with Categoria (28 November, on
  // request); `fundFiltered`: a fund is chosen. Without it (or on wider pages) the page draws Fondo itself, above the list.
  fundFilter?: ReactNode;
  fundFiltered?: boolean;
  monthLimits: { first: Month; last: Month };
  // Shown instead of "Nessuna spesa." when the list is empty because of the fund filter (source text, translated here).
  emptyLabel?: string;
  // Month shown by the "< mese >" bar (kept separately from Abbonamenti) and today's date. The list, the total and the search cover
  // that month, or the week or year chosen as "Periodo" in the filters.
  month: Month; onMonth: (month: Month) => void; today: string;
  // Puts the page's Fondo filter back to "Tutti" (for "Azzera filtri" of the panel).
  onResetFund?: () => void;
  // One more part of the summary, under the total (the trip under way).
  summaryPart?: ReactNode;
};

const shortDateFormat = (locale: string) => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' });
const monthFormat = (locale: string) => new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' });
const monthLabel = (month: string, formatter: Intl.DateTimeFormat, locale: string) => {
  const name = formatter.format(new Date(`${month}-01T00:00:00Z`));
  return name.charAt(0).toLocaleUpperCase(locale) + name.slice(1);
};

// Filter values: every category, those without a (still existing) category, or one category ID.
const ALL = 'all';
const pageSize = 50;
const rowEstimate = 70;
type ExpenseListItem =
  | { kind: 'month'; key: string; month: Month; first: boolean; summary: { count: number; total: number } }
  | { kind: 'day'; key: string; date: string; first: boolean }
  | { kind: 'expense'; key: string; item: Occurrence };
const rowKey = (row: ExpenseListItem) => row.key;

export const ExpenseList = memo(ExpenseListView);

function ExpenseListView({ occurrences, categories, error, onOpen, onOpenSeries, listItems, merchantNames, pendingIds, sharedIds, tripNotes, emptyLabel, fundFilter, fundFiltered = false, monthLimits, month, onMonth, today, onResetFund, summaryPart }: Props) {
  const { t, locale, formatDate, formatAmount } = useI18n();
  const shortDates = useMemo(() => shortDateFormat(locale), [locale]);
  const months = useMemo(() => monthFormat(locale), [locale]);
  const theme = useTheme();
  const [query, setQuery] = useState('');
  // The field shows each letter at once; the list follows in a render that a new letter can interrupt (large archives).
  const searched = useDeferredValue(query);
  const [sort, setSort] = useState<SortOption>('date-desc');
  const [categoryFilter, setCategoryFilter] = useState<string>(ALL);
  const [period, setPeriod] = useState<ExpensePeriod>('month');
  // A day of the week or year shown; `month` follows it, so going back to "Mese" stays in the same place.
  const [day, setDay] = useState(today);
  const span = useMemo(() => periodSpan(period, period === 'month' ? `${month}-01` : day), [period, month, day]);
  const [visibleCount, setVisibleCount] = useState(pageSize);
  // A deleted category leaves expenses pointing at a missing ID: they count as uncategorised.
  const known = useMemo(() => new Set(categories.map((category) => category.id)), [categories]);
  const categoryById = useMemo(() => new Map(categories.map((category) => [category.id, category])), [categories]);
  const filter = categoryFilter === ALL || known.has(categoryFilter) ? categoryFilter : ALL;
  // The period's expenses of the chosen category (and fund), whatever the search says. The search looks only through them (26 December,
  // on request: from 3 December it went through every month): "Periodo" in the filters changes both.
  const periodItems = useMemo(() => occurrences.filter((item) => item.date >= span.from && item.date <= span.to && (filter === ALL || item.category_id === filter)),
    [occurrences, filter, span]);
  const results = useMemo(() => searchAndSort(periodItems, searched, sort, merchantNames), [periodItems, searched, sort, merchantNames]);
  const searching = searched.trim() !== '';
  const periodTotal = useMemo(() => periodItems.reduce((sum, item) => sum + item.amount_minor, 0), [periodItems]);
  const summaries = useMemo(() => expenseMonths(results), [results]);
  const resultsTotal = useMemo(() => results.reduce((sum, item) => sum + item.amount_minor, 0), [results]);
  // The current month still empty, without a search or a category: the bars of the last months take the place of the message.
  const fresh = period === 'month' && month === monthOf(today) && filter === ALL && !searching && periodItems.length === 0;
  const recent = useMemo(() => fresh ? recentMonths(occurrences, month) : null, [fresh, occurrences, month]);
  const byDate = sort === 'date-desc' || sort === 'date-asc';
  const sortIcons: Record<(typeof sortOptions)[number], string> = { 'date-desc': iconShapes.sortNewest, 'date-asc': iconShapes.sortOldest, 'amount-desc': iconShapes.sortAmountHigh, 'amount-asc': iconShapes.sortAmountLow };
  const sortChoices = sortOptions.map((value) => ({ value, label: t(sortLabels[value]), icon: <SvgIcon shape={sortIcons[value]} size={20} color={theme.colors.onSurfaceVariant} /> }));
  const categoryChoices = [{ value: ALL, label: t("Tutte"), icon: <SvgIcon shape={iconShapes.tag} size={20} color={theme.colors.onSurfaceVariant} /> },
    ...categories.map((category) => ({ value: category.id, label: category.label, icon: category.icon ? <CategoryGlyph icon={category.icon} size={20} /> : undefined }))];

  const search = (
    <SearchField plain label={t("Cerca per nome o esercente")} shortLabel={[t("Nome o esercente"), t("Cerca")]} value={query} style={styles.searchGrow}
      onChange={(value) => { setQuery(clipToLength(value, searchPolicy.maxQueryLength)); setVisibleCount(pageSize); }} />
  );
  // The same choices as rows of one group (the "Filtri" panel of the phones, 4 December, on request): icon, title, current choice.
  const categoryRow = (
    <MenuSelect panel whole search={t("Cerca categoria")} label={t("Categoria")} icon={iconShapes.tag} options={categoryChoices} value={filter}
      row={{ title: t("Categoria"), icon: iconShapes.tag, useOptionIcon: true, changed: filter !== ALL }} onChange={(value) => { setCategoryFilter(value); setVisibleCount(pageSize); }} />
  );
  const sortRow = (
    <MenuSelect panel label={t("Ordina")} icon={iconShapes.sort} options={sortChoices} value={sort}
      row={{ title: t("Ordina"), icon: iconShapes.sort, useOptionIcon: true, changed: sort !== 'date-desc' }} onChange={(value) => { setSort(value); setVisibleCount(pageSize); }} />
  );
  const periodIcons: Record<ExpensePeriod, string> = { week: iconShapes.calendarWeek, month: iconShapes.calendarToday, year: iconShapes.calendarYear };
  const periodRow = (
    <MenuSelect panel label={t("Periodo")} icon={iconShapes.calendar} value={period} row={{ title: t("Periodo"), icon: iconShapes.calendar, changed: period !== 'month' }}
      options={expensePeriods.map((value) => ({ value, label: t(expensePeriodLabels[value]), icon: <SvgIcon shape={periodIcons[value]} size={20} color={theme.colors.onSurfaceVariant} /> }))}
      onChange={(value) => { setPeriod(value); if (monthOf(day) !== month) setDay(dayInMonth(month, today)); setVisibleCount(pageSize); }} />
  );
  const lastMonth = monthLimits.last < month ? month : monthLimits.last;
  const range = (): CardRange | undefined => {
    if (period === 'month') return undefined;
    const go = (to: string | null) => to === null ? null : () => { setDay(to); onMonth(monthOf(to)); setVisibleCount(pageSize); };
    const name = (style: 'long' | 'short') => {
      if (period === 'year') return t("Speso nel {p0}", { p0: span.from.slice(0, 4) });
      const sameMonth = monthOf(span.from) === monthOf(span.to), sameYear = span.from.slice(0, 4) === span.to.slice(0, 4);
      const words = { p0: sameMonth ? String(Number(span.from.slice(8))) : formatDate(span.from, { day: 'numeric', month: style, ...(sameYear ? {} : { year: 'numeric' }) }),
        p1: formatDate(span.to, { day: 'numeric', month: style, year: 'numeric' }) };
      // Italian: "dall’8", "all’11".
      const elided = (date: string) => ['08', '11'].includes(date.slice(8));
      return elided(span.from) ? t("Speso dall’{p0} al {p1}", words) : elided(span.to) ? t("Speso dal {p0} all’{p1}", words) : t("Speso dal {p0} al {p1}", words);
    };
    const limits = { first: monthLimits.first, last: lastMonth };
    return { long: name('long'), short: name('short'), previous: go(stepPeriod(period, day, -1, limits, today)), next: go(stepPeriod(period, day, 1, limits, today)),
      today: today >= span.from && today <= span.to ? null : go(today) };
  };
  // Search and the filters button share a row even when no fund exists. The panel contains the available choices.
  const activeFilters = (period !== 'month' ? 1 : 0) + (filter !== ALL ? 1 : 0) + (fundFiltered ? 1 : 0) + (sort !== 'date-desc' ? 1 : 0);
  // Nothing to add up, search or filter: no expense yet, or the current month still empty, whose bars lead to the other months (1 January 2027, on
  // request). With a filter on, the controls stay: they are the way to take it off.
  const bare = activeFilters === 0 && !searching && query === '' && (occurrences.length === 0 || (recent !== null && monthLimits.last <= month));
  // Everything the search found in the period, including results beyond the visible page.
  const found = searching && results.length > 0 ? { count: results.length === 1 ? t("1 spesa trovata") : t("{p0} spese trovate", { p0: results.length }), total: resultsTotal } : undefined;
  const filters = (
    <FiltersPanel joined active={activeFilters} card={(button, open) => <MonthSearchCard middle={summaryPart} open={open} range={range()} found={found} month={month} onMonth={(value) => { onMonth(value); setVisibleCount(pageSize); }} first={monthLimits.first}
      last={lastMonth} today={today} total={periodTotal}>{search}{button}</MonthSearchCard>}
      onReset={() => { setPeriod('month'); setCategoryFilter(ALL); setSort('date-desc'); setVisibleCount(pageSize); onResetFund?.(); }}>
      {periodRow}{fundFilter}{categoryRow}{sortRow}
    </FiltersPanel>
  );

  // By date the month is split by day, and the rows drop the date (26 December, on request, as in the shared groups). The
  // year is split by month, with the totals, and the rows keep the date. By amount there are no headings.
  const byDay = byDate && period !== 'year';
  const dayName = useDayName(today);
  // Headings are their own measured rows, so expense cards stay direct siblings.
  const page = useMemo(() => {
    const rows: ExpenseListItem[] = [];
    results.slice(0, visibleCount).forEach((item, index) => {
      const currentMonth = monthOf(item.date);
      const previous = results[index - 1];
      if (period === 'year' && byDate && (!previous || monthOf(previous.date) !== currentMonth)) {
        rows.push({ kind: 'month', key: `month:${currentMonth}`, month: currentMonth, first: index === 0, summary: summaries.get(currentMonth)! });
      }
      if (byDay && previous?.date !== item.date) rows.push({ kind: 'day', key: `day:${item.date}`, date: item.date, first: index === 0 });
      rows.push({ kind: 'expense', key: item.key, item });
    });
    return rows;
  }, [results, visibleCount, period, byDate, byDay, summaries]);

  const renderRow = useCallback((row: ExpenseListItem) => {
    if (row.kind === 'month') return (
      <View style={[styles.month, row.first && styles.firstMonth]} accessibilityRole="header">
        <View style={styles.monthLabel}>
          <Text variant="titleSmall" style={[styles.monthName, { color: theme.colors.primary }]}>{monthLabel(row.month, months, locale)}</Text>
          <Text variant="labelLarge" style={{ color: theme.colors.onSurfaceVariant }}>{row.summary.count} {row.summary.count === 1 ? t("spesa") : t("spese")}</Text>
        </View>
        <Text variant="labelLarge" style={[styles.amount, { color: theme.colors.onSurfaceVariant }]}>{formatAmount(row.summary.total)}</Text>
      </View>
    );
    if (row.kind === 'day') return <Text variant="titleSmall" accessibilityRole="header" aria-level={2}
      style={[styles.day, !row.first && styles.nextDay, { color: theme.colors.onSurfaceVariant }]}>{dayName(row.date)}</Text>;
    const { item } = row;
    return <ExpenseRow item={item} category={categoryById.get(item.category_id ?? '')}
      products={listItems?.get(item.expenseId)} merchant={merchantNames?.get(item.expenseId)} pending={pendingIds?.has(item.expenseId) ?? false} shared={sharedIds?.has(item.expenseId) ?? false} trip={tripNotes?.get(item.expenseId)}
      dated={!byDay} shortDates={shortDates} formatAmount={formatAmount} onOpen={item.recurrence === null ? onOpen : onOpenSeries} />;
  }, [byDay, dayName, theme.colors, months, locale, t, formatAmount, categoryById, listItems, merchantNames, pendingIds, sharedIds, tripNotes, shortDates, onOpen, onOpenSeries]);

  return (
    <View style={styles.root}>
      {!bare && filters}
      {error && <HelperText type="error" accessibilityRole="alert">{t(error)}</HelperText>}
      {page.length > 0 ? <WindowedList key={locale} items={page} keyOf={rowKey}
        estimate={rowEstimate} renderItem={renderRow} /> : occurrences.length === 0
          ? <EmptyHistoryResults message={t(emptyLabel ?? "Nessuna spesa.")} hint={t(emptyLabel ? "Cambia i filtri o registra una nuova spesa." : "Registra la prima con Nuova spesa.")} />
          : searching || filter !== ALL ? <EmptyHistoryResults search message={t("Nessun risultato.")} hint={t(searching && period !== 'year' ? "Prova con altre parole o allunga il periodo nei filtri." : "Prova con altre parole o cambia i filtri.")} />
            : period !== 'month' ? <EmptyHistoryResults message={t("Nessuna spesa in questo periodo.")} hint={t("Scegli un altro periodo o registra una nuova spesa.")} />
            : recent ? <MonthRecap months={recent} today={today} onOpen={(value) => { onMonth(value); setVisibleCount(pageSize); }} />
            : <EmptyHistoryResults message={t("Nessuna spesa in questo mese.")} hint={t("Scegli un altro mese o registra una nuova spesa.")} />}
      {results.length > visibleCount && <View style={styles.empty}>
        <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }} accessibilityLiveRegion="polite">
          {t("Mostrate {p0} di {p1} spese", { p0: visibleCount, p1: results.length })}
        </Text>
        <Button mode="outlined" style={styles.more} onPress={() => setVisibleCount((count) => count + pageSize)}>{t("Mostra altre spese")}</Button>
      </View>}
      {/* After the last expense of the month (25 December, on request): a habit to consider, away from the form and the figures. */}
      {results.length > 0 && !searching && results.length <= visibleCount && <TipNote id="expenses.threshold" icon={iconShapes.wallet}
        text={t("Se vuoi concentrarti sulle uscite più rilevanti, scegli una soglia minima e lascia fuori le spese inferiori.")} />}
    </View>
  );
}

// Stable props let appending a page leave existing rows alone. A tap opens the expense's detail screen (ExpenseDetail,
// 23 November, on request: it replaced the details opened inside the card); the element around the card carries a stable
// id (`expenseCardId`, by payment for a subscription, which can have several in a month), a hook for checks in the browser.
const ExpenseRow = memo(function ExpenseRow({ item, category, products, merchant, pending, shared, trip, dated,
  shortDates, formatAmount, onOpen }: {
  item: Occurrence;
  category?: Category; products?: readonly string[]; merchant?: string; pending: boolean; shared: boolean; trip?: string; dated: boolean;
  shortDates: Intl.DateTimeFormat; formatAmount: (amount: number) => string;
  onOpen?: (expenseId: string) => void;
}) {
  const { t } = useI18n();
  const theme = useTheme();
  const shortDate = shortDates.format(new Date(`${item.date}T00:00:00Z`));
  // Discreet mark (tonal chip with the lists icon) for expenses registered from a shopping list.
  const listMark = products && <View style={[styles.listMark, { backgroundColor: theme.colors.secondaryContainer }]}>
    <SvgIcon shape={iconShapes.checklist} size={14} color={theme.colors.onSecondaryContainer} />
    <Text variant="labelSmall" style={{ color: theme.colors.onSecondaryContainer }}>{t("Lista spesa")}</Text>
  </View>;
  // Written on this device, not yet on the server (offline): a discreet tonal chip, gone once the server confirms.
  const pendingMark = pending && <View style={[styles.listMark, { backgroundColor: theme.colors.surfaceVariant }]}>
    <SvgIcon shape={iconShapes.sync} size={14} color={theme.colors.onSurfaceVariant} />
    <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant }}>{t("In attesa di invio")}</Text>
  </View>;
  const seriesMark = item.recurrence !== null && <View style={[styles.listMark, { backgroundColor: theme.colors.tertiaryContainer }]}>
    <SvgIcon shape={iconShapes.sync} size={14} color={theme.colors.onTertiaryContainer} />
    <Text variant="labelSmall" style={{ color: theme.colors.onTertiaryContainer }}>{t("Abbonamento")}</Text>
  </View>;
  // Never with the lists' mark: a shared expense does not come from a list, nor waits for the server.
  const sharedMark = shared && <View style={[styles.listMark, { backgroundColor: theme.colors.secondaryContainer }]}>
    <SvgIcon shape={iconShapes.users} size={14} color={theme.colors.onSecondaryContainer} />
    <Text variant="labelSmall" style={{ color: theme.colors.onSecondaryContainer }}>{t("Condivisa")}</Text>
  </View>;
  const tripMark = trip && <View style={[styles.listMark, { backgroundColor: theme.colors.secondaryContainer }]}>
    <SvgIcon shape={iconShapes.compass} size={14} color={theme.colors.onSecondaryContainer} />
    <Text variant="labelSmall" numberOfLines={1} style={[styles.merchantName, { color: theme.colors.onSecondaryContainer }]}>{trip}</Text>
  </View>;
  const several = [listMark, seriesMark, tripMark, pendingMark].filter(Boolean).length > 1;
  const marks = sharedMark ? sharedMark : several ? <View style={styles.marks}>{listMark}{seriesMark}{tripMark}{pendingMark}</View> : listMark || seriesMark || tripMark || pendingMark;
  // Merchant beside the date, in the accent colour with the shop icon, so it reads apart from the date; one line,
  // a long name ends with "…" (whole in the detail screen).
  const merchantMark = merchant && <View style={styles.merchantMark}>
    <SvgIcon shape={iconShapes.store} size={14} color={theme.colors.primary} />
    <Text variant="labelMedium" numberOfLines={1} style={[styles.merchantName, { color: theme.colors.primary }]}>{merchant}</Text>
  </View>;
  return (
    <ListRow nativeID={expenseCardId(item.recurrence === null ? item.expenseId : item.key)} outlined dense opens icon={category?.icon ?? null} title={item.description} subtitle={dated ? shortDate : undefined}
      meta={marks ? <View style={(merchant || dated) && styles.marksAbove}>{marks}</View> : undefined} subtitleExtra={merchantMark}
      pressLabel={t("Apri i dettagli di {p0}, {p1}", { p0: item.description, p1: (item.recurrence !== null ? `${t("Abbonamento")}, ` : '') + (merchant ? `${shortDate}, ${merchant}` : shortDate) + (trip ? `, ${trip}` : '') + (pending ? `, ${t("In attesa di invio")}` : '') })}
      onPress={onOpen ? () => onOpen(item.expenseId) : undefined}
      trailing={<Text variant="titleMedium" style={[listRowStyles.amount, styles.rowAmount]}>{formatAmount(item.amount_minor)}</Text>} />
  );
});

const styles = StyleSheet.create({
  searchGrow: { flex: 1, minWidth: 0 },
  root: { gap: spacing.lg },
  // The first month already sits below the root gap (lg) plus lg of padding; later months get the same total (xxl = 2 × lg) from the previous row.
  month: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.md, paddingTop: spacing.xxl, paddingBottom: spacing.md },
  firstMonth: { paddingTop: spacing.lg },
  // Close to its own rows, apart from the day before (each card already leaves its small gap).
  day: { paddingHorizontal: spacing.md, paddingBottom: spacing.sm },
  nextDay: { paddingTop: spacing.xl },
  monthLabel: { flex: 1, minWidth: 0, gap: spacing.xs },
  monthName: { fontWeight: '700', fontSize: 15, lineHeight: 22 },
  amount: { fontWeight: '600', fontVariant: ['tabular-nums'] },
  rowAmount: { minWidth: 80, textAlign: 'right' },
  empty: { gap: spacing.sm },
  more: { borderRadius: radius.pill },
  merchantMark: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1, minWidth: 0 },
  merchantName: { flexShrink: 1, minWidth: 0 },
  marks: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  // Room between the marks and the merchant or date under them (2 January 2027, on request).
  marksAbove: { paddingBottom: spacing.xs },
  listMark: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', maxWidth: '100%', gap: 4, borderRadius: 999, paddingHorizontal: spacing.sm, paddingVertical: 2, marginTop: 2 },
});
