import { useCallback, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { Portal } from '../../components/Portal';
import { SectionLabel } from '../../components/ActionList';
import { CategoryGlyph } from '../../components/CategoryGlyph';
import { ScreenLayer } from '../../components/ScreenLayer';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { WindowedList } from '../../components/WindowedList';
import type { Category } from '../../domain/category';
import type { Fund } from '../../domain/funds';
import { byDate, type Occurrence } from '../../domain/history';
import { useI18n } from '../../i18n/I18nProvider';
import { groupGap, spacing } from '../../theme/tokens';
import { FundAvatar } from '../funds/FundAvatar';
import { ActivityRow, ActivitySummary } from '../history/ActivityDetail';

// `equivalent`: what some of them are worth in another currency (a trip).
export function TransactionDetails({ title, items, categories, funds = [], equivalent, onClose }: {
  title: string; items: readonly Occurrence[]; categories: readonly Category[]; funds?: readonly Fund[]; equivalent?: (items: readonly Occurrence[]) => string; onClose: () => void;
}) {
  const { t, formatAmount, formatDate } = useI18n();
  const { colors } = useTheme();
  const fundById = useMemo(() => new Map(funds.map((fund) => [fund.id, fund])), [funds]);
  const categoryById = useMemo(() => new Map(categories.map((category) => [category.id, category])), [categories]);
  const sorted = useMemo(() => [...items].sort((a, b) => byDate(b, a)), [items]);
  const mixed = useMemo(() => new Set(items.map((item) => item.category_id ?? '')).size > 1, [items]);
  const total = useMemo(() => items.reduce((sum, item) => sum + item.amount_minor, 0), [items]);
  const count = items.length === 1 ? t('1 transazione') : t('{p0} transazioni', { p0: items.length });
  const label = t('Transazioni');
  const renderRow = useCallback((item: Occurrence) => {
    const category = categoryById.get(item.category_id ?? '');
    const fund = fundById.get(item.fund_id ?? '');
    const ink = { color: colors.onSurfaceVariant };
    const icon = mixed ? category?.icon ? <CategoryGlyph icon={category.icon} size={24} color={ink.color} />
      : <SvgIcon shape={iconShapes.tag} size={24} color={ink.color} /> : undefined;
    return <ActivityRow title={item.description} amount={formatAmount(item.amount_minor)} icon={icon}>
      <View style={styles.metadata}>
        <Text variant="bodyMedium" style={ink}>{[formatDate(item.date), equivalent?.([item])].filter(Boolean).join(' · ')}</Text>
        {fund && <View style={styles.fund}>
          <FundAvatar fund={fund} size={16} />
          <Text variant="bodyMedium" numberOfLines={1} style={[styles.shrink, ink]}>{fund.name}</Text>
        </View>}
      </View>
      {mixed && <Text variant="bodyMedium" numberOfLines={1} style={{ color: colors.primary }}>{category?.label ?? t('Senza categoria')}</Text>}
    </ActivityRow>;
  }, [categoryById, fundById, mixed, colors, equivalent, formatAmount, formatDate, t]);
  return <Portal><ScreenLayer label={title} backLabel={t('Indietro')} onBack={onClose} onEscape={onClose}>
    <ActivitySummary icon={iconShapes.receipt} title={title} amount={formatAmount(total)}>{[equivalent?.(items), count].filter(Boolean).join(' · ')}</ActivitySummary>
    {items.length > 0 ? <View style={styles.group}>
      <SectionLabel label={label} icon={iconShapes.receipt} />
      <View {...{ dataSet: { glassGroup: 'true' } }}>
        <WindowedList items={sorted} keyOf={keyOf} estimate={rowEstimate} gap={groupGap} label={label} renderItem={renderRow} />
      </View>
    </View> : <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{t('Nessuna spesa')}</Text>}
  </ScreenLayer></Portal>;
}

const keyOf = (item: Occurrence) => item.key;
const rowEstimate = 72;

const styles = StyleSheet.create({
  group: { gap: spacing.sm, marginBottom: spacing.lg },
  metadata: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: spacing.sm },
  fund: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, flexShrink: 1, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
});
