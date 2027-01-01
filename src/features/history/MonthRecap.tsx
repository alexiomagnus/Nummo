import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { monthOf, type Month } from '../../domain/funds';
import { useI18n } from '../../i18n/I18nProvider';
import { mixColors } from '../../theme/palette';
import { glassOf, glassSurface } from '../../theme/theme';
import { dashedOutline, radius, spacing } from '../../theme/tokens';
import { entranceDelay, entranceTransition, useChartEntrance } from '../dashboard/chartEntrance';
import { monthsBetween, type SpendingMonth } from './expenseMonths';

// Days in which an empty month is "just started"; after them it has simply no expenses yet.
const startDays = 7;
const growMs = 600;
// An amount over its bar, in `labelLarge`: about this wide per character.
const characterWidth = 8;

// The current month without expenses, in Spese and Analisi (1 January, on request): an empty page on the first of the month looked as
// if the expenses were gone. The bars of the last months (chosen among six drawings, in place of a dashed box with the last total) and the
// new one, dashed: a tap on a bar opens its month. The latest with expenses stands out, with its total. `tall`: alone on the page, in Analisi.
export function MonthRecap({ months, today, tall = false, onOpen }: { months: readonly SpendingMonth[]; today: string; tall?: boolean; onOpen: (month: Month) => void }) {
  const { t, locale, formatDate, formatAmount } = useI18n();
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);
  // The accent, faded: the secondary colour is another hue in some palettes.
  const quiet = mixColors(glassOf(colors).glassSolid, colors.primary, 0.7);
  const { entered, settled } = useChartEntrance(width > 0, growMs + entranceDelay(months.length));
  const capital = (text: string) => text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
  const current = formatDate(today, { month: 'long' });
  const title = Number(today.slice(8)) <= startDays ? t("{p0} è appena iniziato.", { p0: capital(current) })
    // Italian: "ad aprile", "ad agosto".
    : current.startsWith('a') ? t("Ancora nessuna spesa ad {p0}.", { p0: current }) : t("Ancora nessuna spesa a {p0}.", { p0: current });
  const last = [...months].reverse().find(({ total }) => total > 0);
  // The year only where the month alone could be misread.
  const nameOf = (month: Month, style: 'long' | 'short') => capital(formatDate(`${month}-01`, monthsBetween(month, monthOf(today)) < 12 ? { month: style } : { month: style, year: 'numeric' }));
  const height = tall ? 190 : 96;
  const max = Math.max(1, ...months.map(({ total }) => total));
  const amount = last ? formatAmount(last.total) : '';
  // A long amount would run over the bars beside it: it goes under the title.
  const above = width > 0 && amount.length * characterWidth <= (width - barGap * months.length) / (months.length + 1);
  return (
    <View role="group" aria-label={title} style={[styles.box, glassSurface(colors)]}>
      <View>
        <Text variant="titleMedium">{title}</Text>
        {last && width > 0 && !above && <Text variant="bodyMedium" style={{ color: colors.primary }}>{nameOf(last.month, 'long')} <Text variant="labelLarge" style={[styles.amount, { color: colors.primary }]}>{amount}</Text></Text>}
      </View>
      <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={styles.bars}>
        {months.map(({ month, total }, index) => {
          const main = month === last?.month;
          const ink = { color: main ? colors.primary : colors.onSurfaceVariant };
          const column = <>
            {main && above && <Text variant="labelLarge" numberOfLines={1} style={[styles.amount, ink]}>{amount}</Text>}
            <View style={[styles.bar, { height: entered ? Math.max(barLeast, Math.round(total / max * height)) : barLeast, backgroundColor: main ? colors.primary : quiet },
              total === 0 && { height: emptyBar }, !settled && entranceTransition([['height', growMs]], entranceDelay(index))]} />
            <Text variant="labelMedium" numberOfLines={1} style={[ink, main && styles.strong]}>{nameOf(month, 'short')}</Text>
          </>;
          const size = [styles.column, { height: height + labelRoom }];
          return total === 0 ? <View key={month} style={size}>{column}</View>
            : <StateLayerPressable key={month} layerColor={colors.primary} radius={radius.tile} accessibilityRole="button" onPress={() => onOpen(month)} style={size}
              accessibilityLabel={t("Apri {p0}: {p1}", { p0: formatDate(`${month}-01`, { month: 'long', year: 'numeric' }), p1: formatAmount(total) })}>{column}</StateLayerPressable>;
        })}
        <View style={[styles.column, { height: height + labelRoom }]}>
          <View style={[styles.bar, styles.fresh, { borderColor: colors.outline }]} />
          <Text variant="labelMedium" numberOfLines={1} style={[styles.strong, { color: colors.onSurface }]}>{nameOf(monthOf(today), 'short')}</Text>
        </View>
      </View>
    </View>
  );
}

// Room for the amount over the tallest bar and for the name under it.
const labelRoom = 52;
const barGap = spacing.sm;
const barLeast = 12;
const emptyBar = 6;
const styles = StyleSheet.create({
  box: { gap: spacing.md, padding: spacing.lg, borderRadius: radius.group },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: barGap },
  column: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0, alignItems: 'center', justifyContent: 'flex-end', gap: spacing.xs },
  bar: { width: '100%', borderRadius: radius.tile },
  fresh: { height: 34, ...dashedOutline },
  strong: { fontWeight: '600' },
  amount: { fontWeight: '600', fontVariant: ['tabular-nums'] },
});
