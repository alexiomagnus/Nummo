import { useCallback, useDeferredValue, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { Portal } from '../../components/Portal';
import { SectionLabel } from '../../components/ActionList';
import { CategoryGlyph } from '../../components/CategoryGlyph';
import { EmptyNote } from '../../components/EmptyNote';
import { ScreenLayer } from '../../components/ScreenLayer';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { SearchField } from '../../components/TextField';
import { WindowedList } from '../../components/WindowedList';
import type { Category } from '../../domain/category';
import type { Fund } from '../../domain/funds';
import { searchAndSort, type Occurrence } from '../../domain/history';
import { clipToLength, searchPolicy } from '../../domain/policy';
import { useI18n } from '../../i18n/I18nProvider';
import { groupGap, spacing } from '../../theme/tokens';
import { FundAvatar } from '../funds/FundAvatar';
import { ActivityRow, ActivitySummary } from '../history/ActivityDetail';

// Keep it stable (useMemo): the drawn rows render again only when it changes.
export type TransactionActions = Readonly<{
  // Merchant of each expense, by its ID, for the search.
  merchants: ReadonlyMap<string, string>;
  // The detail screens of Uscite, with their editors.
  onOpenExpense: (id: string) => void; onOpenSeries: (id: string) => void;
}>;

// The expenses of a category, a trip or a summary, newest first. With a search, and each row opens its detail, from which it is changed or deleted
// (2 January 2027, on request), as in the transactions of a fund. `items` must follow the archive, so an edit shows here at once.
// `equivalent`: what some of them are worth in another currency (a trip).
export function TransactionDetails({ title, items, categories, funds = [], equivalent, actions, onClose }: {
  title: string; items: readonly Occurrence[]; categories: readonly Category[]; funds?: readonly Fund[]; equivalent?: (items: readonly Occurrence[]) => string; actions: TransactionActions; onClose: () => void;
}) {
  const { t, formatAmount, formatDate } = useI18n();
  const { colors } = useTheme();
  const fundById = useMemo(() => new Map(funds.map((fund) => [fund.id, fund])), [funds]);
  const categoryById = useMemo(() => new Map(categories.map((category) => [category.id, category])), [categories]);
  const [query, setQuery] = useState('');
  const searched = useDeferredValue(query);
  const searching = searched.trim() !== '';
  const shown = useMemo(() => searchAndSort(items, searched, 'date-desc', actions.merchants), [items, searched, actions.merchants]);
  const mixed = useMemo(() => new Set(items.map((item) => item.category_id ?? '')).size > 1, [items]);
  const total = useMemo(() => items.reduce((sum, item) => sum + item.amount_minor, 0), [items]);
  const count = items.length === 1 ? t('1 transazione') : t('{p0} transazioni', { p0: items.length });
  const found = shown.length === 1 ? t('1 transazione trovata') : t('{p0} transazioni trovate', { p0: shown.length });
  const label = t('Transazioni');
  const renderRow = useCallback((item: Occurrence) => {
    const category = categoryById.get(item.category_id ?? '');
    const fund = fundById.get(item.fund_id ?? '');
    const ink = { color: colors.onSurfaceVariant };
    const icon = mixed ? category?.icon ? <CategoryGlyph icon={category.icon} size={24} color={ink.color} />
      : <SvgIcon shape={iconShapes.tag} size={24} color={ink.color} /> : undefined;
    const amount = formatAmount(item.amount_minor);
    return <ActivityRow title={item.description} amount={amount} icon={icon}
      pressLabel={t('Apri i dettagli di {p0}, {p1}', { p0: item.description, p1: [formatDate(item.date), fund?.name, amount].filter(Boolean).join(', ') })}
      onPress={() => (item.recurrence === null ? actions.onOpenExpense : actions.onOpenSeries)(item.expenseId)}>
      <View style={styles.metadata}>
        <Text variant="bodyMedium" style={ink}>{[formatDate(item.date), equivalent?.([item])].filter(Boolean).join(' · ')}</Text>
        {fund && <View style={styles.fund}>
          <FundAvatar fund={fund} size={16} />
          <Text variant="bodyMedium" numberOfLines={1} style={[styles.shrink, ink]}>{fund.name}</Text>
        </View>}
      </View>
      {mixed && <Text variant="bodyMedium" numberOfLines={1} style={{ color: colors.primary }}>{category?.label ?? t('Senza categoria')}</Text>}
    </ActivityRow>;
  }, [categoryById, fundById, mixed, colors, equivalent, actions, formatAmount, formatDate, t]);
  return <Portal><ScreenLayer label={title} backLabel={t('Indietro')} onBack={onClose} onEscape={onClose}>
    <ActivitySummary icon={iconShapes.receipt} title={title} amount={formatAmount(total)}>{[equivalent?.(items), count].filter(Boolean).join(' · ')}</ActivitySummary>
    {items.length > 0 ? <View style={styles.group}>
      <SectionLabel label={label} icon={iconShapes.receipt} />
      <SearchField label={t('Cerca per nome o esercente')} shortLabel={[t('Nome o esercente'), t('Cerca')]} value={query} onChange={(value) => setQuery(clipToLength(value, searchPolicy.maxQueryLength))} />
      <Text variant="bodyMedium" aria-live="polite" style={[styles.found, !searching && styles.quiet, { color: colors.onSurfaceVariant }]}>{searching ? [found, shown.length > 0 && formatAmount(shown.reduce((sum, item) => sum + item.amount_minor, 0))].filter(Boolean).join(' • ') : ''}</Text>
      {shown.length === 0 ? <EmptyNote icon={iconShapes.search} title={t('Nessuna transazione corrisponde alla ricerca.')} /> : <View {...{ dataSet: { glassGroup: 'true' } }}>
        <WindowedList items={shown} keyOf={keyOf} estimate={rowEstimate} gap={groupGap} label={label} renderItem={renderRow} />
      </View>}
    </View> : <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{t('Nessuna spesa')}</Text>}
  </ScreenLayer></Portal>;
}

const keyOf = (item: Occurrence) => item.key;
const rowEstimate = 72;

const styles = StyleSheet.create({
  group: { gap: spacing.sm, marginBottom: spacing.lg },
  found: { paddingHorizontal: spacing.xs },
  // Always there, so it is read out when it changes; without a search it takes no room.
  quiet: { height: 0, marginTop: -spacing.sm },
  metadata: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: spacing.sm },
  fund: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, flexShrink: 1, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
});
