import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { IconButton, Text, useTheme } from 'react-native-paper';
import { useFittingText } from '../../components/fittingText';
import { GlassCardTheme } from '../../components/GlassCardTheme';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { addMonths, monthOf, type Month } from '../../domain/funds';
import { useI18n } from '../../i18n/I18nProvider';
import { glassSurface } from '../../theme/theme';
import { groupGap, layout, radius, spacing } from '../../theme/tokens';

// The head of Uscite → Spese and of a shared group (26 December, on request, chosen among six drawings): one card in two halves. Above, in
// colour, what the month adds up to with the arrows that change it; below, the search and "Filtri" (`children`, both `plain`: the half is
// their box). It took the place of the month bar, the total and the search card, one under the other. The parent draws it as the
// `card` of a FiltersPanel, so the snow settles on the coloured half.
export function MonthSearchCard({ month, onMonth, first, last, today, total, children }: {
  month: Month; onMonth: (month: Month) => void; first: Month; last: Month; today: string; total: number; children: ReactNode;
}) {
  const { t, formatAmount, formatDate } = useI18n();
  const { colors } = useTheme();
  const ink = { color: colors.onPrimaryContainer };
  const labelOf = (style: 'long' | 'short') => {
    const name = formatDate(`${month}-01`, { month: style, year: 'numeric' });
    // Italian: "ad aprile", "ad agosto".
    return name.startsWith('a') ? t("Speso ad {p0}", { p0: name }) : t("Speso a {p0}", { p0: name });
  };
  const label = useFittingText([labelOf('long'), labelOf('short')], { variant: 'titleSmall', style: styles.strong });
  const amount = useFittingText([formatAmount(total)], { variant: 'headlineMedium', style: styles.amount });
  const current = monthOf(today);
  const arrow = (shape: string, name: string, enabled: boolean, by: number) => <IconButton size={24} style={styles.arrow} disabled={!enabled} iconColor={colors.onPrimaryContainer}
    accessibilityLabel={name} onPress={() => onMonth(addMonths(month, by))} icon={({ size, color }) => <SvgIcon shape={shape} size={size} color={color} />} />;
  return (
    <View style={styles.halves}>
      <View style={[styles.month, { backgroundColor: colors.primaryContainer }]}>
        <View role="group" aria-live="polite" aria-label={`${labelOf('long')}: ${formatAmount(total)}`} style={styles.text} onLayout={(event) => { label.onLayout(event); amount.onLayout(event); }}>
          {label.probes}{amount.probes}
          <Text variant="titleSmall" numberOfLines={1} style={[ink, styles.strong]}>{label.text}</Text>
          <Text variant={amount.fits ? 'headlineMedium' : 'titleLarge'} style={[ink, styles.amount]}>{amount.text}</Text>
        </View>
        {month !== current && <StateLayerPressable layerColor={colors.onPrimaryContainer} radius={radius.input} accessibilityRole="button" onPress={() => onMonth(current)} style={styles.today}>
          <Text variant="labelLarge" style={ink}>{t("Oggi")}</Text>
        </StateLayerPressable>}
        <View style={styles.arrows}>
          {arrow(iconShapes.chevronLeft, t("Mese precedente"), month > first, -1)}
          {arrow(iconShapes.chevronRight, t("Mese successivo"), month < last, 1)}
        </View>
      </View>
      <GlassCardTheme><View style={[styles.search, glassSurface(colors)]}>{children}</View></GlassCardTheme>
    </View>
  );
}

const styles = StyleSheet.create({
  halves: { gap: groupGap },
  month: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 88, paddingVertical: spacing.md, paddingLeft: spacing.lg, paddingRight: spacing.sm,
    borderTopLeftRadius: radius.group, borderTopRightRadius: radius.group, borderBottomLeftRadius: radius.groupInner, borderBottomRightRadius: radius.groupInner },
  search: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, padding: spacing.xs,
    borderTopLeftRadius: radius.groupInner, borderTopRightRadius: radius.groupInner, borderBottomLeftRadius: radius.group, borderBottomRightRadius: radius.group },
  text: { flex: 1, minWidth: 0 },
  strong: { fontWeight: '600' },
  amount: { fontWeight: '700', fontVariant: ['tabular-nums'] },
  arrows: { flexDirection: 'row' },
  arrow: { margin: 0, width: layout.minTouch, height: layout.minTouch },
  today: { minHeight: layout.minTouch, paddingHorizontal: spacing.sm, alignItems: 'center', justifyContent: 'center' },
});
