import { StyleSheet, View } from 'react-native';
import { Button } from '../../components/Button';
import { IconButton, Text, useTheme } from 'react-native-paper';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { addMonths, monthKind, monthOf, type Month } from '../../domain/funds';
import { useI18n } from '../../i18n/I18nProvider';
import { spacing } from '../../theme/tokens';

type Props = {
  month: Month; onMonth: (month: Month) => void; first: Month; last: Month; today: string;
};

const kindLabels = { past: 'Mese concluso', current: 'Mese in corso', future: 'Previsione' } as const;

// «< mese >» bar of the Uscite page (Spese and Abbonamenti).
export function MonthBar({ month, onMonth, first, last, today }: Props) {
  const { t, formatDate } = useI18n();
  const { colors } = useTheme();
  const kind = monthKind(month, today);
  const forecast = kind === 'future';
  const label = formatDate(`${month}-01`, { month: 'long', year: 'numeric' });
  return (
    <View style={styles.root}>
      <View style={styles.bar}>
        <View style={styles.slot} />
        <IconButton disabled={month <= first} accessibilityLabel={t("Mese precedente")} onPress={() => onMonth(addMonths(month, -1))}
          icon={({ size, color }) => <SvgIcon shape={iconShapes.chevronLeft} size={size} color={color} />} />
        <View style={styles.title} aria-live="polite">
          <Text variant="titleLarge" numberOfLines={1} style={styles.capitalize}>{label}</Text>
          <Text variant="labelMedium" style={{ color: forecast ? colors.tertiary : colors.onSurfaceVariant }}>
            {t(kindLabels[kind])}
          </Text>
        </View>
        <IconButton disabled={month >= last} accessibilityLabel={t("Mese successivo")} onPress={() => onMonth(addMonths(month, 1))}
          icon={({ size, color }) => <SvgIcon shape={iconShapes.chevronRight} size={size} color={color} />} />
        <View style={styles.slot}>
          {month !== monthOf(today) && <Text variant="labelLarge" accessibilityRole="button" onPress={() => onMonth(monthOf(today))} style={{ color: colors.primary }}>{t("Oggi")}</Text>}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.xs },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  // Two slots of the same width flank the arrows: «Oggi» fills the right one, so the month stays centred and the bar symmetric.
  slot: { width: 40, minHeight: 40, alignItems: 'center', justifyContent: 'center' },
  title: { alignItems: 'center', flexShrink: 1, minWidth: 0 },
  capitalize: { textTransform: 'capitalize' },
  line: { textAlign: 'center' },
  strong: { fontWeight: '600' },
  number: { fontVariant: ['tabular-nums'] },
});
