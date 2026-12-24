import { seriesLabel } from './seriesLabel';
import { useI18n } from '../../i18n/I18nProvider';
import { useState } from 'react';
import { glassSurface } from '../../theme/theme';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { Button } from '../../components/Button';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import type { Breakdown, Series } from '../../domain/history';
import { transition } from '../../theme/motion';
import { layout, motion, radius, spacing } from '../../theme/tokens';
import { seriesColor, type ChartColors } from './charts';
import { useHaptics } from '../../components/Haptics';
import { blockHeight, blockLayout, blockRadius, blockTileBounds, compactBlockHeight } from './categoryPresentation';
import { blockLabelColors } from './blockLabels';
import { entranceDelay, entranceStagger, entranceStaggerLimit, entranceTransition, useChartEntrance } from './chartEntrance';

type Props = {
  data: Breakdown;
  counts: ReadonlyMap<string, number>;
  maxHeight?: number;
  compact: boolean;
  stretchDetails?: boolean;
  legendAlignment?: { height: number; detailHeight: number };
  colors: ChartColors;
  active: number | null;
  onActive: (index: number | null) => void;
  percent: (part: number, total: number) => string;
  // Opens the transactions of a series in the period.
  onOpen: (key: string) => void;
};

// Geometry and selection changes ease; the global reduced-motion rule (GlobalStyle) shortens them to ~0.
const tileTransition = transition(['left', 'top', 'width', 'height', 'opacity', 'background-color', 'border-color'], motion.long);
// Entrance (chartEntrance): the tiles appear from the largest to the smallest, each fading in while growing from 85%.
const tileFade = 350;
const tileGrow = 600;
const tileStart = 0.85;
const entranceLength = tileGrow + entranceStagger * entranceStaggerLimit;

// Squarified treemap of the spending by category (proportional areas, see treemap.ts). Hover previews a tile, a click or
// tap selects it (second press clears); the panel below always shows the previewed or selected category, so the page does
// not jump while the pointer moves.
export function BlockChart({ data, counts, colors, active, onActive, percent, onOpen, maxHeight, compact, stretchDetails = false, legendAlignment }: Props) {
  const { t, formatAmount } = useI18n();
  const theme = useTheme();
  const [hovered, setHovered] = useState<number | null>(null);
  const haptic = useHaptics(); // on selecting a part of the chart ("Vibrazione" in Settings)
  const shown = hovered ?? active;
  const focus = shown === null ? null : data.series[shown] ?? null;
  const focusCount = focus ? counts.get(focus.key) ?? 0 : 0;
  const focusShare = focus ? percent(focus.total, data.total) : null;
  const [width, setWidth] = useState(0);
  const onLayout = (event: LayoutChangeEvent) => setWidth(Math.round(event.nativeEvent.layout.width));
  const indexOf = new Map<Series, number>(data.series.map((series, index) => [series, index]));
  const { ink, layer } = blockLabelColors(theme.dark, theme.colors.onSurface);
  const muted = { color: theme.colors.onSurfaceVariant };
  // Reserve both title lines and room for the percentage to wrap below the amount.
  const minimumPanelHeight = theme.fonts.titleMedium.lineHeight + theme.fonts.titleLarge.lineHeight +
    theme.fonts.bodyMedium.lineHeight + layout.minTouch + 2 * spacing.md + spacing.sm + spacing.xs - (stretchDetails ? spacing.sm : 0);
  const alignedPanelHeight = Math.max(minimumPanelHeight, legendAlignment?.detailHeight ?? 0);
  const availablePlotHeight = (legendAlignment?.height ?? 0) - alignedPanelHeight - spacing.md;
  const alignPanel = availablePlotHeight >= 300;
  const panelHeight = alignPanel ? alignedPanelHeight : minimumPanelHeight;
  // Give spare legend height to the plot while keeping short legends from shrinking it.
  const desktopPlotHeight = alignPanel ? availablePlotHeight : blockHeight(width) + 20;
  const { height, tiles } = blockLayout(data.series, width, compact ? compactBlockHeight(width) : maxHeight,
    stretchDetails ? desktopPlotHeight : undefined);
  const surface = glassSurface(theme.colors);
  const { entered, settled } = useChartEntrance(width > 0, entranceLength);
  return (
    <View style={[styles.chart, stretchDetails && styles.stretch]}>
      <View onLayout={onLayout} style={{ height }} role="group" accessibilityLabel={t("Blocchi delle spese per categoria")}
        onPointerLeave={() => setHovered(null)}>
        {width > 0 && tiles.map(({ item: series, x, y, w, h }) => {
          const index = indexOf.get(series)!;
          const selected = active === index;
          const share = percent(series.total, data.total);
          const bounds = blockTileBounds({ x, y, w, h });
          const corner = blockRadius(bounds, radius.tile);
          const name = seriesLabel(series, t);
          const amount = formatAmount(series.total);
          // With a selection the other tiles recede; the selected one keeps full colour and an outline.
          const dimmed = active !== null && !selected && hovered !== index;
          return (
            <StateLayerPressable key={series.key} layerColor={layer} radius={corner} role="button"
              // A press ends any preview. Focus previews only from the keyboard: a tap leaves the focus on the tile, and the
              // browser fires focus again when the window or tab comes back, which must not open details nobody chose.
              onPress={() => { haptic(); setHovered(null); onActive(selected ? null : index); }} aria-pressed={selected}
              onHoverIn={() => setHovered(index)}
              onHoverOut={stretchDetails ? undefined : () => setHovered((current) => (current === index ? null : current))}
              onFocus={(event) => { if (isKeyboardFocus(event.currentTarget)) setHovered(index); }} onBlur={() => setHovered((current) => (current === index ? null : current))}
              accessibilityLabel={`${name}: ${amount}, ${share}`}
              tabIndex={0}
              style={[styles.tile, settled ? tileTransition : entranceTransition([['opacity', tileFade], ['transform', tileGrow]], entranceDelay(index)), {
                left: bounds.x, top: bounds.y, width: bounds.w, height: bounds.h,
                backgroundColor: seriesColor(series, colors), opacity: entered ? (dimmed ? 0.55 : 1) : 0,
              }, !settled && { transform: [{ scale: entered ? 1 : tileStart }] }]}>
              <View pointerEvents="none" style={[StyleSheet.absoluteFill, tileTransition, {
                borderWidth: 2, borderColor: selected ? ink : 'transparent', borderRadius: corner,
              }]} />
            </StateLayerPressable>
          );
        })}
      </View>
      {/* Fixed-height details: name, amount, share and transactions of the previewed or selected category. */}
      <View style={[styles.panel, stretchDetails && [styles.stretch, styles.desktopPanel], { minHeight: panelHeight }, surface]} aria-live="polite">
        {focus ? <>
          <View style={stretchDetails ? [styles.summaryRow, { minHeight: theme.fonts.titleMedium.lineHeight * 2 }] : styles.summaryStack}>
            <View style={[styles.panelHeader, stretchDetails && [styles.grow, styles.desktopHeader]]}>
              <View style={[styles.swatch, stretchDetails && { marginTop: (theme.fonts.titleMedium.lineHeight - 14) / 2 }, { backgroundColor: seriesColor(focus, colors) }]} />
              <Text variant="titleMedium" numberOfLines={2} style={styles.grow}>{seriesLabel(focus, t)}</Text>
            </View>
            <View style={[styles.facts, stretchDetails && styles.desktopFacts]}>
              <Text variant="titleLarge" style={styles.amount}>{formatAmount(focus.total)}</Text>
              <Text variant={stretchDetails ? "labelMedium" : "bodyMedium"}
                style={stretchDetails ? [styles.share, { backgroundColor: theme.colors.secondaryContainer, color: theme.colors.onSecondaryContainer }] : muted}
                accessibilityLabel={stretchDetails ? t("{p0} del totale", { p0: focusShare ?? '' }) : undefined}>
                {stretchDetails ? focusShare : t("{p0} del totale", { p0: focusShare ?? '' })}
              </Text>
            </View>
          </View>
          <View style={stretchDetails ? styles.desktopFooter : undefined}>
            {stretchDetails && <Text variant="labelLarge">
              {focusCount === 1 ? t("1 transazione") : t("{p0} transazioni", { p0: focusCount })}
            </Text>}
            {shown === active
              ? <View style={!stretchDetails && styles.start}>
                  <Button mode="text" compact onPress={() => onOpen(focus.key)}
                    contentStyle={stretchDetails && styles.trailingAction}
                    icon={({ size, color }) => <SvgIcon shape={stretchDetails ? iconShapes.chevronRight : iconShapes.list}
                      size={stretchDetails ? 16 : size} color={color} />}>
                    {t("Mostra transazioni")}
                  </Button>
                </View>
              : !stretchDetails && <Text variant="bodySmall" style={muted}>{t("Seleziona il blocco per vederne le transazioni.")}</Text>}
          </View>
        </> : <Text variant="bodyMedium" style={muted}>{t("Tocca un blocco per vedere i dettagli della categoria.")}</Text>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { position: 'absolute', overflow: 'hidden' },
  chart: { gap: spacing.md },
  // Tall enough for the selected state (header, facts, link): previews and selections never move the legend below.
  panel: { borderRadius: radius.group, padding: spacing.lg, gap: spacing.sm, justifyContent: 'center' },
  desktopPanel: { paddingVertical: spacing.md },
  summaryRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  summaryStack: { gap: spacing.sm },
  share: { width: 48, textAlign: 'center', borderRadius: radius.pill, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs },
  desktopFooter: { minHeight: layout.minTouch, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  desktopHeader: { alignItems: 'flex-start' },
  desktopFacts: { flexWrap: 'nowrap', alignItems: 'center', columnGap: spacing.sm },
  panelHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  swatch: { width: 14, height: 14, borderRadius: 3 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: spacing.lg, rowGap: spacing.xs },
  amount: { fontWeight: '700', fontVariant: ['tabular-nums'] },
  stretch: { flexGrow: 1 },
  grow: { flex: 1, minWidth: 0 },
  trailingAction: { flexDirection: 'row-reverse' },
  start: { alignSelf: 'flex-start', marginLeft: -spacing.sm },
});

// Keyboard focus only (`:focus-visible`): pointer focus and the focus restored to the last focused tile when the window
// or tab is reactivated do not count.
function isKeyboardFocus(target: unknown): boolean {
  const element = target as { matches?: (selector: string) => boolean } | null;
  try { return element?.matches?.(':focus-visible') ?? false; } catch { return false; }
}
