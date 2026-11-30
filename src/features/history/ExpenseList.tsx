import { listJumpRowCount } from '../../components/ListJump';
import { useI18n } from '../../i18n/I18nProvider';
import { memo, useCallback, useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { HelperText, Text, TextInput, useTheme } from 'react-native-paper';
import { Button } from '../../components/Button';
import type { Category } from '../../domain/category';
import { clipToLength, searchPolicy } from '../../domain/policy';
import { searchAndSort, sortLabels, sortOptions, type Occurrence, type SortOption } from '../../domain/history';
import { leadingIcon } from '../../components/FieldIcon';
import { MenuSelect } from '../../components/MenuSelect';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { Reveal } from '../../components/Reveal';
import { ListGroup } from '../../components/ActionList';
import { FilterSummary, FiltersButton, ResetFiltersButton, SearchCard } from './FiltersButton';
import { ListRow, listRowStyles } from '../../components/ListRow';
import { WindowedList } from '../../components/WindowedList';
import { CategoryGlyph } from '../../components/CategoryGlyph';
import { inputOutline, layout, radius, spacing } from '../../theme/tokens';
import { useSizeClass } from '../../theme/useSizeClass';
import { expenseMonths } from './expenseMonths';
import { expenseCardId } from './ExpenseDetail';
import { MonthBar } from './MonthBar';
import { MonthTotalCard } from './MonthTotalCard';
import { monthRange } from '../../domain/monthSpending';
import { monthOf, type Month } from '../../domain/funds';

type Props = {
  occurrences: readonly Occurrence[];
  categories: readonly Category[];
  error: string | null;
  // Opens the expense's detail screen (ExpenseDetail, drawn by the workspace above the list).
  onOpen?: (expenseId: string) => void;
  // Expenses that registered a shopping list → the products bought (marked «Lista spesa», listed in the details).
  listItems?: ReadonlyMap<string, readonly string[]>;
  // Merchant name of each expense (by expense ID); expenses without one have no entry.
  merchantNames?: ReadonlyMap<string, string>;
  // Expenses written on this device and not yet confirmed by the server (Advanced mode, offline): «In attesa di invio».
  pendingIds?: ReadonlySet<string>;
  // The page's «Fondo» filter, handed over so that on phones it lives in the «Filtri» panel with Categoria (28 November, on
  // request); `fundLabel` describes the active choice. Without it (or on wider pages) the page draws Fondo itself, above the list.
  fundFilter?: ReactNode;
  fundLabel?: string;
  // Shown instead of «Nessuna spesa.» when the list is empty because of the fund filter (source text, translated here).
  emptyLabel?: string;
  // Month shown by the «< mese >» bar (kept separately from Abbonamenti) and today's date: without a search the list is that month's.
  month: Month; onMonth: (month: Month) => void; today: string;
  // Puts the page's Fondo filter back to «Tutti i fondi» (for «Azzera filtri» of the panel).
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
  | { kind: 'expense'; key: string; item: Occurrence };
const rowKey = (row: ExpenseListItem) => row.key;

export const ExpenseList = memo(ExpenseListView);

function ExpenseListView({ occurrences, categories, error, onOpen, listItems, merchantNames, pendingIds, emptyLabel, fundFilter, fundLabel, month, onMonth, today, onResetFund }: Props) {
  const { t, locale } = useI18n();
  const shortDates = useMemo(() => shortDateFormat(locale), [locale]);
  const months = useMemo(() => monthFormat(locale), [locale]);
  const amounts = useMemo(() => new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR' }), [locale]);
  const theme = useTheme();
  const size = useSizeClass();
  const compact = size === 'compact';
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SortOption>('date-desc');
  const [categoryFilter, setCategoryFilter] = useState<string>(ALL);
  const [visibleCount, setVisibleCount] = useState(pageSize);
  const [filtersOpen, setFiltersOpen] = useState(false);
  // A deleted category leaves expenses pointing at a missing ID: they count as uncategorised.
  const known = useMemo(() => new Set(categories.map((category) => category.id)), [categories]);
  const categoryById = useMemo(() => new Map(categories.map((category) => [category.id, category])), [categories]);
  const filter = categoryFilter === ALL || known.has(categoryFilter) ? categoryFilter : ALL;
  const results = useMemo(() => {
    const scoped = filter === ALL ? occurrences
      : occurrences.filter((item) => item.category_id === filter);
    // A search looks through every month; otherwise the list is the month chosen in the bar (3 December, on request).
    const inMonth = query.trim() === '' ? scoped.filter((item) => monthOf(item.date) === month) : scoped;
    return searchAndSort(inMonth, query, sort);
  }, [occurrences, filter, query, sort, month]);
  const searching = query.trim() !== '';
  const monthEntries = useMemo(() => occurrences.filter((item) => filter === ALL || item.category_id === filter).map((item) => ({
    id: item.key, amount_minor: item.amount_minor, description: item.description, category_id: item.category_id, expense_date: item.date,
    recurrence: null, created_at: '' })), [occurrences, filter]);
  // The month's expenses of the chosen category (and fund), whatever the search says.
  const monthItems = useMemo(() => occurrences.filter((item) => monthOf(item.date) === month && (filter === ALL || item.category_id === filter)), [occurrences, filter, month]);
  const monthTotal = useMemo(() => monthItems.reduce((sum, item) => sum + item.amount_minor, 0), [monthItems]);
  const range = useMemo(() => monthRange(monthEntries, today, false), [monthEntries, today]);
  const summaries = useMemo(() => expenseMonths(results), [results]);
  const resultsTotal = useMemo(() => results.reduce((sum, item) => sum + item.amount_minor, 0), [results]);
  const byDate = sort === 'date-desc' || sort === 'date-asc';
  const sortIcons: Record<(typeof sortOptions)[number], string> = { 'date-desc': iconShapes.sortNewest, 'date-asc': iconShapes.sortOldest, 'amount-desc': iconShapes.sortAmountHigh, 'amount-asc': iconShapes.sortAmountLow };
  const sortChoices = sortOptions.map((value) => ({ value, label: t(sortLabels[value]), icon: <SvgIcon shape={sortIcons[value]} size={20} color={theme.colors.onSurfaceVariant} /> }));
  const categoryChoices = [{ value: ALL, label: t("Tutte le categorie"), icon: <SvgIcon shape={iconShapes.tag} size={20} color={theme.colors.onSurfaceVariant} /> },
    ...categories.map((category) => ({ value: category.id, label: category.label, icon: category.icon ? <CategoryGlyph icon={category.icon} size={20} /> : undefined }))];

  const search = (
    <TextInput outlineStyle={inputOutline} label={t("Cerca per nome")} accessibilityLabel={t("Cerca per nome")} mode="outlined" value={query}
      onChangeText={(value) => { setQuery(clipToLength(value, searchPolicy.maxQueryLength)); setVisibleCount(pageSize); }} autoCorrect={false} style={compact ? styles.searchGrow : styles.search}
      left={leadingIcon(iconShapes.search)}
      right={query ? <TextInput.Icon accessibilityLabel={t("Cancella ricerca")} onPress={() => { setQuery(''); setVisibleCount(pageSize); }}
        icon={({ size, color }) => <SvgIcon shape={iconShapes.close} size={size} color={color} />} /> : undefined} />
  );
  const sortSelect = (
    <MenuSelect panel iconOnPhones label={t("Ordina")} icon={iconShapes.sort} options={sortChoices} value={sort}
      onChange={(value) => { setSort(value); setVisibleCount(pageSize); }} style={styles.select} />
  );
  const categorySelect = (
    <MenuSelect panel whole iconOnPhones label={t("Categoria")} icon={iconShapes.tag} options={categoryChoices} value={filter}
      onChange={(value) => { setCategoryFilter(value); setVisibleCount(pageSize); }} style={styles.select} />
  );
  // The same choices as rows of one group (the «Filtri» panel of the phones, 4 December, on request): icon, title, current choice.
  const categoryRow = (
    <MenuSelect panel whole label={t("Categoria")} icon={iconShapes.tag} options={categoryChoices} value={filter}
      row={{ title: t("Categoria"), icon: iconShapes.tag }} onChange={(value) => { setCategoryFilter(value); setVisibleCount(pageSize); }} />
  );
  const sortRow = (
    <MenuSelect panel label={t("Ordina")} icon={iconShapes.sort} options={sortChoices} value={sort}
      row={{ title: t("Ordina"), icon: iconShapes.sort }} onChange={(value) => { setSort(value); setVisibleCount(pageSize); }} />
  );
  // Phones (28 November, on request): the search and a «Filtri» button share a row; Fondo, Categoria and Ordina open under it. The button says how many filters are on, so a hidden one is never forgotten.
  const activeFilters = (filter !== ALL ? 1 : 0) + (fundLabel !== undefined ? 1 : 0) + (sort !== 'date-desc' ? 1 : 0);
  const phoneFilters = fundFilter !== undefined;
  const hasExpenses = occurrences.length > 0;
  const filterSummary = <FilterSummary entries={[
    [t("Fondo"), fundLabel, iconShapes.wallet],
    [t("Categoria"), filter === ALL ? undefined : categoryById.get(filter)?.label, iconShapes.tag],
    [t("Ordina"), sort === 'date-desc' ? undefined : t(sortLabels[sort]), iconShapes.sort],
  ]} />;
  const filters = phoneFilters ? (
    <View style={[styles.toolbar, styles.toolbarCompact]}>
      <SearchCard><View style={[styles.searchRow, !hasExpenses && { justifyContent: 'flex-end' }]}>
        {hasExpenses && search}
        <FiltersButton active={activeFilters} open={filtersOpen} onToggle={() => setFiltersOpen((open) => !open)} />
      </View>{filterSummary}</SearchCard>
      {filtersOpen && <Reveal><ListGroup>{fundFilter}{categoryRow}{sortRow}</ListGroup>
        <ResetFiltersButton active={activeFilters} onReset={() => { setCategoryFilter(ALL); setSort('date-desc'); setVisibleCount(pageSize); onResetFund?.(); }} />
      </Reveal>}
    </View>
  ) : (
    <SearchCard><View style={[styles.toolbar, compact && styles.toolbarCompact]}>
      {search}
      {/* Secondary filters: they sit side by side under the search on phones, in the same line on wider pages. */}
      <View style={compact ? styles.selectsCompact : styles.selects}>
        {sortSelect}
        {categorySelect}
      </View>
    </View>{filterSummary}</SearchCard>
  );

  // Month headings are their own measured rows, so expense cards stay direct siblings.
  const page = useMemo(() => {
    const rows: ExpenseListItem[] = [];
    let jumpAfterIndex = -1;
    results.slice(0, visibleCount).forEach((item, index) => {
      const currentMonth = monthOf(item.date);
      const previous = results[index - 1];
      if (searching && byDate && (!previous || monthOf(previous.date) !== currentMonth)) {
        rows.push({ kind: 'month', key: `month:${currentMonth}`, month: currentMonth, first: index === 0, summary: summaries.get(currentMonth)! });
      }
      if (index === listJumpRowCount - 1) jumpAfterIndex = rows.length;
      rows.push({ kind: 'expense', key: item.key, item });
    });
    return { rows, jumpAfterIndex };
  }, [results, visibleCount, searching, byDate, summaries]);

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
    const { item } = row;
    return <ExpenseRow item={item} category={categoryById.get(item.category_id ?? '')}
      products={listItems?.get(item.expenseId)} merchant={merchantNames?.get(item.expenseId)} pending={pendingIds?.has(item.expenseId) ?? false}
      shortDates={shortDates} amounts={amounts} onOpen={onOpen} />;
  }, [theme.colors, months, locale, t, amounts, categoryById, listItems, merchantNames, pendingIds, shortDates, onOpen]);

  const totalCount = results.length === 1 ? t("1 spesa") : t("{p0} spese", { p0: results.length });

  return (
    <View style={styles.root}>
      <MonthBar month={month} onMonth={(value) => { onMonth(value); setVisibleCount(pageSize); }} first={range.first}
        last={range.last < month ? month : range.last} today={today} />
      <MonthTotalCard total={monthTotal} count={monthItems.length} />
      {(hasExpenses || (phoneFilters && fundLabel !== undefined)) && filters}
      {error && <HelperText type="error" accessibilityRole="alert">{t(error)}</HelperText>}
      {/* Search total across every matching month, including results beyond the visible page. */}
      {results.length > 0 && searching && (
        <Text variant="bodyMedium" role="group" style={{ color: theme.colors.onSurfaceVariant }}
          accessibilityLabel={t("Totale: {p0}, {p1}", { p0: amounts.format(resultsTotal / 100), p1: totalCount })}>
          {totalCount}{'\u2002|\u2002'}<Text variant="bodyMedium" style={[styles.strong, { color: theme.colors.onSurface }]}>{amounts.format(resultsTotal / 100)}</Text>
        </Text>
      )}
      {page.rows.length > 0 ? <WindowedList key={locale} items={page.rows} keyOf={rowKey}
        estimate={rowEstimate} jumpAfterIndex={page.jumpAfterIndex} renderItem={renderRow} /> : <View role="list">
        {occurrences.length === 0 && <Text variant="bodyLarge" style={{ color: theme.colors.onSurfaceVariant }}>{t(emptyLabel ?? "Nessuna spesa.")}</Text>}
        {occurrences.length > 0 && results.length === 0 && !searching && filter === ALL && (
          <Text variant="bodyLarge" style={{ color: theme.colors.onSurfaceVariant }}>{t("Nessuna spesa in questo mese.")}</Text>
        )}
        {occurrences.length > 0 && results.length === 0 && (searching || filter !== ALL) && (
          <View style={styles.empty}>
            <Text variant="bodyLarge" style={{ color: theme.colors.onSurfaceVariant }}>{t("Nessun risultato.")}</Text>
          </View>
        )}
      </View>}
      {results.length > visibleCount && <View style={styles.empty}>
        <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }} accessibilityLiveRegion="polite">
          {t("Mostrate {p0} di {p1} spese", { p0: visibleCount, p1: results.length })}
        </Text>
        <Button mode="outlined" onPress={() => setVisibleCount((count) => count + pageSize)}>{t("Mostra altre spese")}</Button>
      </View>}
    </View>
  );
}

// Stable props let appending a page leave existing rows alone. A tap opens the expense's detail screen (ExpenseDetail,
// 23 November, on request: it replaced the details opened inside the card); the element around the card carries a stable
// id (`expenseCardId`), a hook for checks in the browser.
const ExpenseRow = memo(function ExpenseRow({ item, category, products, merchant, pending,
  shortDates, amounts, onOpen }: {
  item: Occurrence;
  category?: Category; products?: readonly string[]; merchant?: string; pending: boolean;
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
  const marks = listMark && pendingMark ? <View style={styles.marks}>{listMark}{pendingMark}</View> : listMark || pendingMark;
  // Merchant beside the date, in the accent colour with the shop icon, so it reads apart from the date; one line,
  // a long name ends with «…» (whole in the detail screen).
  const merchantMark = merchant && <View style={styles.merchantMark}>
    <SvgIcon shape={iconShapes.store} size={14} color={theme.colors.primary} />
    <Text variant="labelMedium" numberOfLines={1} style={[styles.merchantName, { color: theme.colors.primary }]}>{merchant}</Text>
  </View>;
  return (
    <ListRow nativeID={expenseCardId(item.expenseId)} outlined dense opens icon={category?.icon ?? null} title={item.description} subtitle={shortDate}
      meta={marks || undefined} subtitleExtra={merchantMark}
      pressLabel={t("Apri i dettagli di {p0}, {p1}", { p0: item.description, p1: (merchant ? `${shortDate}, ${merchant}` : shortDate) + (pending ? `, ${t("In attesa di invio")}` : '') })}
      onPress={onOpen ? () => onOpen(item.expenseId) : undefined}
      trailing={<Text variant="titleMedium" style={[listRowStyles.amount, styles.rowAmount]}>{formatAmount(item.amount_minor)}</Text>} />
  );
});

const styles = StyleSheet.create({
  // Search grows twice as much as each selector; everything wraps naturally when space runs out.
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', gap: spacing.md },
  toolbarCompact: { flexDirection: 'column', flexWrap: 'nowrap', alignItems: 'stretch' },
  search: { flexGrow: 2, flexBasis: 240, minWidth: 0 },
  searchCompact: { minWidth: 0 },
  searchGrow: { flex: 1, minWidth: 0 },
  searchRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.md },
  // Ordina and Categoria stay one group: equal halves of the row, or of what the search leaves.
  selects: { flexGrow: 3, flexBasis: 480, flexDirection: 'row', gap: spacing.md, minWidth: 0 },
  selectsCompact: { flexDirection: 'row', gap: spacing.md },
  select: { flex: 1, minWidth: 0 },
  root: { gap: spacing.lg },
  // The first month already sits below the root gap (lg) plus lg of padding; later months get the same total (xxl = 2 × lg) from the previous row.
  month: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.md, paddingTop: spacing.xxl, paddingBottom: spacing.md },
  firstMonth: { paddingTop: spacing.lg },
  monthLabel: { flex: 1, minWidth: 0, gap: spacing.xs },
  monthName: { fontWeight: '700', fontSize: 15, lineHeight: 22 },
  amount: { fontWeight: '600', fontVariant: ['tabular-nums'] },
  rowAmount: { minWidth: 80, textAlign: 'right' },
  empty: { gap: spacing.sm },
  merchantMark: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1, minWidth: 0 },
  merchantName: { flexShrink: 1, minWidth: 0 },
  marks: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  listMark: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4, borderRadius: 999, paddingHorizontal: spacing.sm, paddingVertical: 2, marginTop: 2 },
  strong: { fontWeight: '600' },
});
