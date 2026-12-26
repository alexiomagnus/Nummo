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
import { expenseMonths } from './expenseMonths';
import { expenseCardId } from './ExpenseDetail';
import { MonthSearchCard } from './MonthSearchCard';
import { useDayName } from './useDayName';
import { monthOf, type Month } from '../../domain/funds';

type Props = {
  occurrences: readonly Occurrence[];
  categories: readonly Category[];
  error: string | null;
  // Opens the expense's detail screen (ExpenseDetail, drawn by the workspace above the list).
  onOpen?: (expenseId: string) => void;
  // Expenses that registered a shopping list → the products bought (marked "Lista spesa", listed in the details).
  listItems?: ReadonlyMap<string, readonly string[]>;
  // Merchant name of each expense (by expense ID); expenses without one have no entry.
  merchantNames?: ReadonlyMap<string, string>;
  // Expenses written on this device and not yet confirmed by the server (Advanced mode, offline): "In attesa di invio".
  pendingIds?: ReadonlySet<string>;
  // Shares of shared expenses: "Condivisa".
  sharedIds?: ReadonlySet<string>;
  // The page's "Fondo" filter, handed over so that on phones it lives in the "Filtri" panel with Categoria (28 November, on
  // request); `fundFiltered`: a fund is chosen. Without it (or on wider pages) the page draws Fondo itself, above the list.
  fundFilter?: ReactNode;
  fundFiltered?: boolean;
  monthLimits: { first: Month; last: Month };
  // Shown instead of "Nessuna spesa." when the list is empty because of the fund filter (source text, translated here).
  emptyLabel?: string;
  // Month shown by the "< mese >" bar (kept separately from Abbonamenti) and today's date: without a search the list is that month's.
  month: Month; onMonth: (month: Month) => void; today: string;
  // Puts the page's Fondo filter back to "Tutti i fondi" (for "Azzera filtri" of the panel).
  onResetFund?: () => void;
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

function ExpenseListView({ occurrences, categories, error, onOpen, listItems, merchantNames, pendingIds, sharedIds, emptyLabel, fundFilter, fundFiltered = false, monthLimits, month, onMonth, today, onResetFund }: Props) {
  const { t, locale } = useI18n();
  const shortDates = useMemo(() => shortDateFormat(locale), [locale]);
  const months = useMemo(() => monthFormat(locale), [locale]);
  const amounts = useMemo(() => new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR' }), [locale]);
  const theme = useTheme();
  const [query, setQuery] = useState('');
  // The field shows each letter at once; the list follows in a render that a new letter can interrupt (large archives).
  const searched = useDeferredValue(query);
  const [sort, setSort] = useState<SortOption>('date-desc');
  const [categoryFilter, setCategoryFilter] = useState<string>(ALL);
  const [visibleCount, setVisibleCount] = useState(pageSize);
  // A deleted category leaves expenses pointing at a missing ID: they count as uncategorised.
  const known = useMemo(() => new Set(categories.map((category) => category.id)), [categories]);
  const categoryById = useMemo(() => new Map(categories.map((category) => [category.id, category])), [categories]);
  const filter = categoryFilter === ALL || known.has(categoryFilter) ? categoryFilter : ALL;
  const results = useMemo(() => {
    const scoped = filter === ALL ? occurrences
      : occurrences.filter((item) => item.category_id === filter);
    // A search looks through every month; otherwise the list is the month chosen in the bar (3 December, on request).
    const inMonth = searched.trim() === '' ? scoped.filter((item) => monthOf(item.date) === month) : scoped;
    return searchAndSort(inMonth, searched, sort);
  }, [occurrences, filter, searched, sort, month]);
  const searching = searched.trim() !== '';
  // The month's expenses of the chosen category (and fund), whatever the search says.
  const monthItems = useMemo(() => occurrences.filter((item) => monthOf(item.date) === month && (filter === ALL || item.category_id === filter)), [occurrences, filter, month]);
  const monthTotal = useMemo(() => monthItems.reduce((sum, item) => sum + item.amount_minor, 0), [monthItems]);
  const summaries = useMemo(() => expenseMonths(results), [results]);
  const resultsTotal = useMemo(() => results.reduce((sum, item) => sum + item.amount_minor, 0), [results]);
  const byDate = sort === 'date-desc' || sort === 'date-asc';
  const sortIcons: Record<(typeof sortOptions)[number], string> = { 'date-desc': iconShapes.sortNewest, 'date-asc': iconShapes.sortOldest, 'amount-desc': iconShapes.sortAmountHigh, 'amount-asc': iconShapes.sortAmountLow };
  const sortChoices = sortOptions.map((value) => ({ value, label: t(sortLabels[value]), icon: <SvgIcon shape={sortIcons[value]} size={20} color={theme.colors.onSurfaceVariant} /> }));
  const categoryChoices = [{ value: ALL, label: t("Tutte le categorie"), icon: <SvgIcon shape={iconShapes.tag} size={20} color={theme.colors.onSurfaceVariant} /> },
    ...categories.map((category) => ({ value: category.id, label: category.label, icon: category.icon ? <CategoryGlyph icon={category.icon} size={20} /> : undefined }))];

  const search = (
    <SearchField plain label={t("Cerca per nome")} shortLabel={t("Cerca")} value={query} style={styles.searchGrow}
      onChange={(value) => { setQuery(clipToLength(value, searchPolicy.maxQueryLength)); setVisibleCount(pageSize); }} />
  );
  // The same choices as rows of one group (the "Filtri" panel of the phones, 4 December, on request): icon, title, current choice.
  const categoryRow = (
    <MenuSelect panel whole label={t("Categoria")} icon={iconShapes.tag} options={categoryChoices} value={filter}
      row={{ title: t("Categoria"), icon: iconShapes.tag, useOptionIcon: true, changed: filter !== ALL }} onChange={(value) => { setCategoryFilter(value); setVisibleCount(pageSize); }} />
  );
  const sortRow = (
    <MenuSelect panel label={t("Ordina")} icon={iconShapes.sort} options={sortChoices} value={sort}
      row={{ title: t("Ordina"), icon: iconShapes.sort, useOptionIcon: true, changed: sort !== 'date-desc' }} onChange={(value) => { setSort(value); setVisibleCount(pageSize); }} />
  );
  // Search and the filters button share a row even when no fund exists. The panel contains the available choices.
  const activeFilters = (filter !== ALL ? 1 : 0) + (fundFiltered ? 1 : 0) + (sort !== 'date-desc' ? 1 : 0);
  const filters = (
    <FiltersPanel plain active={activeFilters} card={(button) => <MonthSearchCard month={month} onMonth={(value) => { onMonth(value); setVisibleCount(pageSize); }} first={monthLimits.first}
      last={monthLimits.last < month ? month : monthLimits.last} today={today} total={monthTotal}>{search}{button}</MonthSearchCard>}
      onReset={() => { setCategoryFilter(ALL); setSort('date-desc'); setVisibleCount(pageSize); onResetFund?.(); }}>
      {fundFilter}{categoryRow}{sortRow}
    </FiltersPanel>
  );

  // By date the month is split by day, and the rows drop the date (26 December, on request, as in the shared groups). A search crosses
  // the months: its headings are the months with their totals, and the rows keep the date. By amount there are no headings.
  const byDay = byDate && !searching;
  const dayName = useDayName(today);
  // Headings are their own measured rows, so expense cards stay direct siblings.
  const page = useMemo(() => {
    const rows: ExpenseListItem[] = [];
    results.slice(0, visibleCount).forEach((item, index) => {
      const currentMonth = monthOf(item.date);
      const previous = results[index - 1];
      if (searching && byDate && (!previous || monthOf(previous.date) !== currentMonth)) {
        rows.push({ kind: 'month', key: `month:${currentMonth}`, month: currentMonth, first: index === 0, summary: summaries.get(currentMonth)! });
      }
      if (byDay && previous?.date !== item.date) rows.push({ kind: 'day', key: `day:${item.date}`, date: item.date, first: index === 0 });
      rows.push({ kind: 'expense', key: item.key, item });
    });
    return rows;
  }, [results, visibleCount, searching, byDate, byDay, summaries]);

  const renderRow = useCallback((row: ExpenseListItem) => {
    if (row.kind === 'month') return (
      <View style={[styles.month, row.first && styles.firstMonth]} accessibilityRole="header">
        <View style={styles.monthLabel}>
          <Text variant="titleSmall" style={[styles.monthName, { color: theme.colors.primary }]}>{monthLabel(row.month, months, locale)}</Text>
          <Text variant="labelLarge" style={{ color: theme.colors.onSurfaceVariant }}>{row.summary.count} {row.summary.count === 1 ? t("spesa") : t("spese")}</Text>
        </View>
        <Text variant="labelLarge" style={[styles.amount, { color: theme.colors.onSurfaceVariant }]}>{amounts.format(row.summary.total / 100)}</Text>
      </View>
    );
    if (row.kind === 'day') return <Text variant="titleSmall" accessibilityRole="header" aria-level={2}
      style={[styles.day, !row.first && styles.nextDay, { color: theme.colors.onSurfaceVariant }]}>{dayName(row.date)}</Text>;
    const { item } = row;
    return <ExpenseRow item={item} category={categoryById.get(item.category_id ?? '')}
      products={listItems?.get(item.expenseId)} merchant={merchantNames?.get(item.expenseId)} pending={pendingIds?.has(item.expenseId) ?? false} shared={sharedIds?.has(item.expenseId) ?? false}
      dated={!byDay} shortDates={shortDates} amounts={amounts} onOpen={onOpen} />;
  }, [byDay, dayName, theme.colors, months, locale, t, amounts, categoryById, listItems, merchantNames, pendingIds, sharedIds, shortDates, onOpen]);

  const totalCount = results.length === 1 ? t("1 spesa") : t("{p0} spese", { p0: results.length });

  return (
    <View style={styles.root}>
      {filters}
      {error && <HelperText type="error" accessibilityRole="alert">{t(error)}</HelperText>}
      {/* Search total across every matching month, including results beyond the visible page. */}
      {results.length > 0 && searching && (
        <Text variant="bodyMedium" role="group" style={{ color: theme.colors.onSurfaceVariant }}
          accessibilityLabel={t("Totale: {p0}, {p1}", { p0: amounts.format(resultsTotal / 100), p1: totalCount })}>
          {totalCount}{' • '}<Text variant="bodyMedium" style={[styles.strong, { color: theme.colors.onSurface }]}>{amounts.format(resultsTotal / 100)}</Text>
        </Text>
      )}
      {page.length > 0 ? <WindowedList key={locale} items={page} keyOf={rowKey}
        estimate={rowEstimate} renderItem={renderRow} /> : occurrences.length === 0
          ? <EmptyHistoryResults message={t(emptyLabel ?? "Nessuna spesa.")} hint={t(emptyLabel ? "Cambia i filtri o registra una nuova spesa." : "Registra la prima con Nuova spesa.")} />
          : searching || filter !== ALL ? <EmptyHistoryResults search message={t("Nessun risultato.")} hint={t("Prova con altre parole o cambia i filtri.")} />
            : <EmptyHistoryResults message={t("Nessuna spesa in questo mese.")} hint={t("Scegli un altro mese o registra una nuova spesa.")} />}
      {results.length > visibleCount && <View style={styles.empty}>
        <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }} accessibilityLiveRegion="polite">
          {t("Mostrate {p0} di {p1} spese", { p0: visibleCount, p1: results.length })}
        </Text>
        <Button mode="outlined" style={styles.more} onPress={() => setVisibleCount((count) => count + pageSize)}>{t("Mostra altre spese")}</Button>
      </View>}
      {/* After the last expense of the month (25 December, on request): a habit to consider, away from the form and the figures. */}
      {results.length > 0 && !searching && results.length <= visibleCount && <TipNote id="expenses.threshold" icon={iconShapes.euro}
        text={t("Se vuoi concentrarti sulle uscite più rilevanti, scegli una soglia indicativa, per esempio 5 o 10 euro, e lascia fuori le spese inferiori.")} />}
    </View>
  );
}

// Stable props let appending a page leave existing rows alone. A tap opens the expense's detail screen (ExpenseDetail,
// 23 November, on request: it replaced the details opened inside the card); the element around the card carries a stable
// id (`expenseCardId`), a hook for checks in the browser.
const ExpenseRow = memo(function ExpenseRow({ item, category, products, merchant, pending, shared, dated,
  shortDates, amounts, onOpen }: {
  item: Occurrence;
  category?: Category; products?: readonly string[]; merchant?: string; pending: boolean; shared: boolean; dated: boolean;
  shortDates: Intl.DateTimeFormat; amounts: Intl.NumberFormat;
  onOpen?: (expenseId: string) => void;
}) {
  const { t } = useI18n();
  const theme = useTheme();
  const formatAmount = (minor: number) => amounts.format(minor / 100);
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
  // Never with the lists' mark: a shared expense does not come from a list, nor waits for the server.
  const sharedMark = shared && <View style={[styles.listMark, { backgroundColor: theme.colors.secondaryContainer }]}>
    <SvgIcon shape={iconShapes.users} size={14} color={theme.colors.onSecondaryContainer} />
    <Text variant="labelSmall" style={{ color: theme.colors.onSecondaryContainer }}>{t("Condivisa")}</Text>
  </View>;
  const marks = sharedMark ? sharedMark : listMark && pendingMark ? <View style={styles.marks}>{listMark}{pendingMark}</View> : listMark || pendingMark;
  // Merchant beside the date, in the accent colour with the shop icon, so it reads apart from the date; one line,
  // a long name ends with "…" (whole in the detail screen).
  const merchantMark = merchant && <View style={styles.merchantMark}>
    <SvgIcon shape={iconShapes.store} size={14} color={theme.colors.primary} />
    <Text variant="labelMedium" numberOfLines={1} style={[styles.merchantName, { color: theme.colors.primary }]}>{merchant}</Text>
  </View>;
  return (
    <ListRow nativeID={expenseCardId(item.expenseId)} outlined dense opens icon={category?.icon ?? null} title={item.description} subtitle={dated ? shortDate : undefined}
      meta={marks || undefined} subtitleExtra={merchantMark}
      pressLabel={t("Apri i dettagli di {p0}, {p1}", { p0: item.description, p1: (merchant ? `${shortDate}, ${merchant}` : shortDate) + (pending ? `, ${t("In attesa di invio")}` : '') })}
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
  listMark: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4, borderRadius: 999, paddingHorizontal: spacing.sm, paddingVertical: 2, marginTop: 2 },
  strong: { fontWeight: '600' },
});
