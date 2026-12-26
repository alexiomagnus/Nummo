import { useState } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { IconTile } from '../../components/ListRow';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import type { Category } from '../../domain/category';
import { transition } from '../../theme/motion';
import { SnowPile } from '../../components/SnowPile';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { useI18n } from '../../i18n/I18nProvider';
import { glassSurface } from '../../theme/theme';
import { radius, spacing } from '../../theme/tokens';
import { rankCategories, type RankingRow } from './insights';
import { seriesColor, type ChartColors } from './charts';
import { seriesLabel } from './seriesLabel';
import { categoryPercent } from './categoryPresentation';
import { entranceDelay, entranceStagger, entranceStaggerLimit, entranceTransition, useChartEntrance } from './chartEntrance';

// From this width of the chart the category cards sit two to a row (user's request, 27 November: one per row left a wide desktop mostly empty).
const twoColumnsFrom = 720;

// Entrance when the chart is chosen (chartEntrance): each card fades in while rising a little, then its bar grows from zero on
// the soft entrance curve, one card after the other. Once settled, a change of period moves every bar at once (fillTransition).
// The fill grows in width, not with scaleX: a scaled pill squashed its rounded end, and a short bar ended almost square.
// Ten bars relaid out for less than a second cost nothing.
const fillTransition = transition(['width', 'background-color'], 400);
const cardFade = 350;
const cardRise = 8;
const barGrow = 800;
const barAfterCard = 80;
const entranceLength = barAfterCard + barGrow + entranceStagger * entranceStaggerLimit;

export function BarChart({ rows, total, colors, categories, onOpen }: {
  rows: readonly RankingRow[]; total: number; colors: ChartColors;
  categories: readonly Category[]; onOpen: (key: string) => void;
}) {
  const { t, formatAmount } = useI18n();
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const { entered, settled } = useChartEntrance(true, entranceLength);
  const twoColumns = width >= twoColumnsFrom;
  const sorted = rankCategories(rows, 'amount');
  const maximum = Math.max(0, ...sorted.map(row => row.total));
  const icons = new Map(categories.map(category => [category.id, category.icon]));
  return <View style={styles.bars} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
    <View role="list" accessibilityLabel={t('Barre delle spese per categoria')} style={styles.list}>
      {sorted.map((series, index) => {
        const name = seriesLabel(series, t);
        const amount = formatAmount(series.total);
        const share = categoryPercent(series.total, total);
        const delay = entranceDelay(index);
        return <View key={series.key} role="listitem" style={[twoColumns ? styles.half : styles.full,
          !settled && [entranceTransition([['opacity', cardFade], ['transform', cardFade + 100]], delay),
            { opacity: entered ? 1 : 0, transform: [{ translateY: entered ? 0 : cardRise }] }]]}>
          {/* One tonal card per category: icon, name and amount on top; below, the bar (length against the largest
              category) and the share of the total in a fixed pill, so the shares line up from card to card. */}
          <StateLayerPressable role="button" layerColor={theme.colors.onSurface} radius={radius.group - 1}
            onPress={() => onOpen(series.key)}
            accessibilityLabel={[name, amount, share].filter(Boolean).join(', ')}
            style={[styles.card, glassSurface(theme.colors)]}>
            <View style={styles.header}>
              <IconTile icon={icons.get(series.key) ?? null} size={40} />
              <View style={styles.figures}>
                <Text variant="titleMedium" numberOfLines={1} style={styles.label}>{name}</Text>
                <Text variant="titleMedium" style={styles.amount}>{amount}</Text>
              </View>
              <SvgIcon shape={iconShapes.chevronRight} size={24} color={theme.colors.onSurfaceVariant} />
            </View>
            <View style={styles.meter}>
              <View style={[styles.track, { backgroundColor: colors.grid }]} aria-hidden>
                <View style={[styles.fill, { backgroundColor: seriesColor(series, colors),
                  width: `${entered && maximum > 0 ? (series.total / maximum) * 100 : 0}%` } as ViewStyle, fillTransition, !settled && entranceTransition([['width', barGrow]], delay + barAfterCard)]} />
              </View>
              <View style={[styles.share, { backgroundColor: theme.colors.secondaryContainer }]}>
                <Text variant="labelLarge" style={{ color: theme.colors.onSecondaryContainer, fontVariant: ['tabular-nums'] }}>{share}</Text>
              </View>
            </View>
          </StateLayerPressable>
          {index === 0 && <SnowPile radius={radius.group} />}
        </View>;
      })}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  bars: { gap: spacing.sm },
  list: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  full: { width: '100%' },
  half: { width: `calc(50% - ${spacing.md / 2}px)` } as ViewStyle,
  // The box of the grouped rows and cards of the other pages: dialog corner and a 1 px outline on every size (user's request, 27 November).
  card: { padding: spacing.lg, gap: spacing.md, borderRadius: radius.group, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  // The amount goes under the name where both do not fit on one line.
  figures: { flex: 1, minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: spacing.md },
  label: { flexGrow: 1, flexShrink: 1, flexBasis: 'auto', minWidth: 0 },
  amount: { flexShrink: 0, fontWeight: '700', fontVariant: ['tabular-nums'] },
  meter: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  track: { flex: 1, height: 16, borderRadius: radius.pill, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.pill },
  share: { minWidth: 56, height: 32, paddingHorizontal: spacing.md, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
});
