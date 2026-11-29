import { useCallback, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Portal, Text, useTheme } from 'react-native-paper';
import { AppDialog } from '../../components/AppDialog';
import { ListScrollView } from '../../components/ListScrollView';
import { ListRow } from '../../components/ListRow';
import { WindowedList } from '../../components/WindowedList';
import type { Category } from '../../domain/category';
import type { Fund } from '../../domain/funds';
import { FundAvatar } from '../funds/FundAvatar';
import type { Occurrence } from '../../domain/history';
import { useI18n } from '../../i18n/I18nProvider';
import { groupGap, radius, spacing } from '../../theme/tokens';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { useSizeClass } from '../../theme/useSizeClass';

// `funds` (archived included): a row whose expense has a fund shows its avatar and name.
// One category (the title names it): rows without its icon and name, only date and fund under the description; the
// header gives count and total, the amount sits on the right at every size (user's request, 21 November: the same
// category and icon on every row were confusing).
// Several categories («Altre»): each row keeps icon and category name.
export function TransactionDetails({ title, items, categories, funds = [], onClose }: {
  title: string; items: readonly Occurrence[]; categories: readonly Category[]; funds?: readonly Fund[]; onClose: () => void;
}) {
  const { t, formatAmount, formatDate } = useI18n();
  const { colors } = useTheme();
  const fundById = useMemo(() => new Map(funds.map((fund) => [fund.id, fund])), [funds]);
  const categoryById = useMemo(() => new Map(categories.map((category) => [category.id, category])), [categories]);
  const compact = useSizeClass() === 'compact';
  // Sorted, counted and summed once per list (not at every render): «Altre categorie» can hold thousands of rows.
  const sorted = useMemo(() => [...items].sort((a, b) => b.date.localeCompare(a.date) || a.key.localeCompare(b.key)), [items]);
  const mixed = useMemo(() => new Set(items.map((item) => item.category_id ?? '')).size > 1, [items]);
  const total = useMemo(() => items.reduce((sum, item) => sum + item.amount_minor, 0), [items]);
  const count = items.length === 1 ? t('1 transazione') : t('{p0} transazioni', { p0: items.length });
  const renderRow = useCallback((item: Occurrence) => {
    const category = categoryById.get(item.category_id ?? '');
    const amount = <Text style={{ fontVariant: ['tabular-nums'] }}>{formatAmount(item.amount_minor)}</Text>;
    const fund = fundById.get(item.fund_id ?? '');
    // Date, then the category in another colour, then the fund with its avatar: on one line from medium; on phones the
    // fund has a line of its own under date and category (user's requests, 21 November: briefly beside the category in
    // 278b016, then back below).
    const categoryName = <Text variant="labelMedium" numberOfLines={1} style={[styles.shrink, { color: colors.primary }]}>{category?.label ?? t('Senza categoria')}</Text>;
    const fundMark = fund && <View style={[styles.fund, compact && styles.fundBelow]}>
      <FundAvatar fund={fund} size={16} />
      <Text variant="labelMedium" numberOfLines={1} style={[styles.shrink, { color: colors.onSurfaceVariant }]}>{fund.name}</Text>
    </View>;
    if (!mixed) {
      const fundInline = fund && <View style={styles.fund}>
        <FundAvatar fund={fund} size={16} />
        <Text variant="labelMedium" numberOfLines={1} style={[styles.shrink, { color: colors.onSurfaceVariant }]}>{fund.name}</Text>
      </View>;
      return <ListRow key={item.key} outlined dense icon={null} iconless title={item.description}
        subtitle={formatDate(item.date)} subtitleExtra={fundInline || undefined} trailing={amount} />;
    }
    const extra = compact ? categoryName : <View style={styles.extra}>{categoryName}{fundMark}</View>;
    return <ListRow key={item.key} outlined dense icon={category?.icon ?? null} title={item.description}
      subtitle={formatDate(item.date)} subtitleExtra={extra} subtitleBelow={compact ? fundMark : undefined}
      meta={compact ? amount : undefined} trailing={compact ? undefined : amount} />;
  }, [categoryById, fundById, mixed, compact, colors, formatAmount, formatDate, t]);
  return <Portal><AppDialog visible onDismiss={onClose}>
    <AppDialog.Title>{title}</AppDialog.Title>
    <AppDialog.Content>
      {/* Summary card (4 December, on request): the total first, the count beside it, in the colours of the page's key figures. */}
      <View style={[styles.summary, { backgroundColor: colors.primaryContainer }]} role="group"
        aria-label={`${t('Totale: {p0}', { p0: formatAmount(total) })}, ${count}`}>
        <View style={[styles.tile, { backgroundColor: colors.primary }]}><SvgIcon shape={iconShapes.receipt} size={24} color={colors.onPrimary} /></View>
        <View style={styles.summaryText}>
          <Text variant="labelLarge" style={{ color: colors.onPrimaryContainer }}>{t('Totale')}</Text>
          <Text variant="headlineSmall" style={[styles.total, { color: colors.onPrimaryContainer }]}>{formatAmount(total)}</Text>
        </View>
        <Text variant="titleSmall" style={{ color: colors.onPrimaryContainer }}>{count}</Text>
      </View>
    </AppDialog.Content>
    <AppDialog.ScrollArea style={styles.area}><ListScrollView contentContainerStyle={items.length > 0 && styles.transactions}>
      {!items.length && <Text>{t('Nessuna spesa')}</Text>}
      {/* Only the rows near the visible band are drawn (WindowedList); same rows, order and look as the full list. */}
      <WindowedList items={sorted} keyOf={keyOf} estimate={rowEstimate} gap={groupGap} renderItem={renderRow} />
    </ListScrollView></AppDialog.ScrollArea>
    {/* No «Chiudi»: the screen's Back closes it (user's request, 23 November). */}
  </AppDialog></Portal>;
}

const keyOf = (item: Occurrence) => item.key;
// A dense outlined row (52 + 2 × 4 padding + 2 border) and the gap after it; rows with the fund on a line of their own are taller.
const rowEstimate = 66;

const styles = StyleSheet.create({
  // Only ListRow draws separators; the area's dividers appear only on an edge that hides rows (AppDialog.ScrollArea).
  area: { minHeight: 0 },
  transactions: { gap: groupGap },
  summary: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, borderRadius: radius.group, paddingVertical: spacing.md, paddingHorizontal: spacing.lg },
  tile: { width: 44, height: 44, borderRadius: radius.control, alignItems: 'center', justifyContent: 'center' },
  summaryText: { flex: 1, minWidth: 0 },
  extra: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexShrink: 1, minWidth: 0 },
  fund: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1, minWidth: 0 },
  fundBelow: { marginTop: 2 },
  shrink: { flexShrink: 1, minWidth: 0 },
  total: { fontWeight: '600', fontVariant: ['tabular-nums'] },
});
