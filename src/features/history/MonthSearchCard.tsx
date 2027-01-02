import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { IconButton, Text, useTheme } from 'react-native-paper';
import { useFittingText } from '../../components/fittingText';
import { GlassCardTheme } from '../../components/GlassCardTheme';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { addMonths, monthKind, monthOf, type Month } from '../../domain/funds';
import { useI18n } from '../../i18n/I18nProvider';
import { glassSurface } from '../../theme/theme';
import { transition } from '../../theme/motion';
import { groupGap, layout, motion, radius, spacing } from '../../theme/tokens';

// The head of Uscite (Spese and Abbonamenti) (26 December, on request, chosen among six drawings): one card in two halves. Above, in
// colour, what the month adds up to with the arrows that change it; below, the search and "Filtri" (`children`, both `plain`: the half is
// their box). `open`: the filters
// go on below as its third part. It took the place of the month bar, the total and the search card, one under the other. The parent draws it as the
// `card` of a FiltersPanel, so the snow settles on the coloured half. `renewals`: the total is of the subscriptions, paid in a past month, due
// in the others. `onOpen`: the total opens its details, with a small list beside it to say so where there is room.
// `range`: a week or a year in place of the month (Spese, "Periodo" in the filters), with its name and where the arrows and "Oggi" lead (null = nowhere).
// `middle`: one more part between the two halves (the trip under way).
// `found`: what a search found, how many and their total, as one more part under it (26 December, on request, chosen among six drawings).
export type CardRange = { long: string; short: string; previous: (() => void) | null; next: (() => void) | null; today: (() => void) | null };
export function MonthSearchCard({ month, onMonth, first, last, today, total, renewals = false, range, found, onOpen, open, middle, children }: {
  month: Month; onMonth: (month: Month) => void; first: Month; last: Month; today: string; total: number; renewals?: boolean; range?: CardRange; found?: { count: string; total: number }; onOpen?: () => void; open: boolean; middle?: ReactNode; children: ReactNode;
}) {
  const { t, formatAmount, formatDate } = useI18n();
  const { colors } = useTheme();
  const ink = { color: colors.onPrimaryContainer };
  const labelOf = (style: 'long' | 'short') => {
    if (range) return range[style];
    const name = formatDate(`${month}-01`, { month: style, year: 'numeric' });
    // Italian: "ad aprile", "ad agosto".
    const vowel = name.startsWith('a');
    if (renewals) return monthKind(month, today) !== 'past' ? t("Rinnovi di {p0}", { p0: name }) : vowel ? t("Pagati ad {p0}", { p0: name }) : t("Pagati a {p0}", { p0: name });
    return vowel ? t("Speso ad {p0}", { p0: name }) : t("Speso a {p0}", { p0: name });
  };
  const label = useFittingText([labelOf('long'), labelOf('short')], { variant: 'titleSmall', style: styles.strong });
  const amount = useFittingText([formatAmount(total)], { variant: 'headlineMedium', style: styles.amount, inset: onOpen ? openIcon + spacing.sm : 0 });
  const current = monthOf(today);
  const arrow = (shape: string, name: string, go: (() => void) | null) => <IconButton size={24} style={styles.arrow} disabled={!go} iconColor={colors.onPrimaryContainer}
    accessibilityLabel={name} onPress={() => go?.()} icon={({ size, color }) => <SvgIcon shape={shape} size={size} color={color} />} />;
  const step = (by: number) => () => onMonth(addMonths(month, by));
  const goToday = range ? range.today : month !== current ? () => onMonth(current) : null;
  const name = `${labelOf('long')}: ${formatAmount(total)}`;
  const texts = <View style={onOpen ? styles.text : undefined} onLayout={(event) => { label.onLayout(event); amount.onLayout(event); }}>
    {label.probes}{amount.probes}
    <Text variant="titleSmall" numberOfLines={2} style={[ink, styles.strong]}>{label.text}</Text>
    <View style={styles.amountRow}>
      <Text variant={amount.fits ? 'headlineMedium' : 'titleLarge'} style={[ink, styles.amount]}>{amount.text}</Text>
      {onOpen && amount.fits && <SvgIcon shape={iconShapes.list} size={openIcon} color={colors.onPrimaryContainer} />}
    </View>
  </View>;
  return (
    <View style={styles.halves}>
      <View style={[styles.month, onOpen && styles.opens, { backgroundColor: colors.primaryContainer }]}>
        {onOpen
          ? <StateLayerPressable layerColor={colors.onPrimaryContainer} radius={0} accessibilityRole="button" aria-haspopup="dialog" accessibilityLabel={name} onPress={onOpen} style={styles.open}>{texts}</StateLayerPressable>
          : <View role="group" aria-live="polite" aria-label={name} style={styles.text}>{texts}</View>}
        {goToday && <StateLayerPressable layerColor={colors.onPrimaryContainer} radius={radius.input} accessibilityRole="button" onPress={goToday} style={styles.today}>
          <Text variant="labelLarge" style={ink}>{t("Oggi")}</Text>
        </StateLayerPressable>}
        <View style={styles.arrows}>
          {arrow(iconShapes.chevronLeft, range ? t("Periodo precedente") : t("Mese precedente"), range ? range.previous : month > first ? step(-1) : null)}
          {arrow(iconShapes.chevronRight, range ? t("Periodo successivo") : t("Mese successivo"), range ? range.next : month < last ? step(1) : null)}
        </View>
      </View>
      {middle}
      <GlassCardTheme><View style={[styles.search, cornerFade, (open || found) && styles.goesOn, glassSurface(colors)]}>{children}</View></GlassCardTheme>
      {found && <View role="group" aria-live="polite" aria-label={t("Totale: {p0}, {p1}", { p0: formatAmount(found.total), p1: found.count })} style={[styles.search, styles.found, cornerFade, open && styles.goesOn, glassSurface(colors)]}>
        <Text variant="bodyMedium" style={[styles.text, { color: colors.onSurfaceVariant }]}>{found.count}</Text>
        <Text variant="titleMedium" style={styles.amount}>{formatAmount(found.total)}</Text>
      </View>}
    </View>
  );
}

const openIcon = 20;
const cornerFade = transition(['border-radius'], motion.long);
const styles = StyleSheet.create({
  halves: { gap: groupGap },
  month: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 88, paddingVertical: spacing.md, paddingLeft: spacing.lg, paddingRight: spacing.sm,
    borderTopLeftRadius: radius.group, borderTopRightRadius: radius.group, borderBottomLeftRadius: radius.groupInner, borderBottomRightRadius: radius.groupInner },
  search: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, padding: spacing.xs,
    borderTopLeftRadius: radius.groupInner, borderTopRightRadius: radius.groupInner, borderBottomLeftRadius: radius.group, borderBottomRightRadius: radius.group },
  goesOn: { borderBottomLeftRadius: radius.groupInner, borderBottomRightRadius: radius.groupInner },
  found: { gap: spacing.md, minHeight: 48, paddingVertical: spacing.sm, paddingHorizontal: spacing.lg },
  text: { flex: 1, minWidth: 0 },
  // The press layer reaches the left edge and the top of the half, which clips it to its corners.
  open: { flex: 1, minWidth: 0, alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', paddingLeft: spacing.lg, paddingVertical: spacing.md },
  opens: { paddingVertical: 0, paddingLeft: 0, overflow: 'hidden' },
  amountRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  strong: { fontWeight: '600' },
  amount: { fontWeight: '700', fontVariant: ['tabular-nums'] },
  arrows: { flexDirection: 'row' },
  arrow: { margin: 0, width: layout.minTouch, height: layout.minTouch, borderRadius: radius.pill },
  today: { minHeight: layout.minTouch, paddingHorizontal: spacing.sm, alignItems: 'center', justifyContent: 'center' },
});
