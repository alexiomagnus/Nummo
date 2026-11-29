import { StyleSheet, View } from 'react-native';
import { IconButton, Text, useTheme } from 'react-native-paper';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { addMonths, monthKind, monthOf, type Month } from '../../domain/funds';
import { useI18n } from '../../i18n/I18nProvider';
import { useSizeClass } from '../../theme/useSizeClass';
import { spacing } from '../../theme/tokens';

type StepProps = {
  title: string; status: string; forecast?: boolean;
  canPrevious: boolean; canNext: boolean; onPrevious: () => void; onNext: () => void;
  previousLabel: string; nextLabel: string;
  // Shown (right of the arrows, in a slot as wide as the empty one on the left) when the bar is not on the current period.
  onToday?: () => void;
};

// «< period >» bar: the title with a status line under it, an arrow on each side. Shared by Uscite (months) and Analisi (week, month, year).
export function StepBar({ title, status, forecast = false, canPrevious, canNext, onPrevious, onNext, previousLabel, nextLabel, onToday }: StepProps) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const compact = useSizeClass() === 'compact';
  return (
    <View style={styles.root}>
      <View style={styles.bar}>
        <View style={styles.slot} />
        <IconButton size={20} style={styles.arrow} disabled={!canPrevious} accessibilityLabel={previousLabel} onPress={onPrevious}
          icon={({ size, color }) => <SvgIcon shape={iconShapes.chevronLeft} size={size} color={color} />} />
        <View style={styles.title} aria-live="polite">
          <Text variant={compact ? "titleMedium" : "titleLarge"} numberOfLines={1} style={styles.capitalize}>{title}</Text>
          <Text variant="labelMedium" style={{ color: forecast ? colors.tertiary : colors.onSurfaceVariant }}>{status}</Text>
        </View>
        <IconButton size={20} style={styles.arrow} disabled={!canNext} accessibilityLabel={nextLabel} onPress={onNext}
          icon={({ size, color }) => <SvgIcon shape={iconShapes.chevronRight} size={size} color={color} />} />
        <View style={styles.slot}>
          {onToday && <Text variant="labelLarge" accessibilityRole="button" onPress={onToday} style={{ color: colors.primary }}>{t("Oggi")}</Text>}
        </View>
      </View>
    </View>
  );
}

const kindLabels = { past: 'Mese concluso', current: 'Mese in corso', future: 'Previsione' } as const;

type Props = {
  month: Month; onMonth: (month: Month) => void; first: Month; last: Month; today: string;
};

// «< mese >» bar of the Uscite page (Spese and Abbonamenti).
export function MonthBar({ month, onMonth, first, last, today }: Props) {
  const { t, formatDate } = useI18n();
  const kind = monthKind(month, today);
  return <StepBar title={formatDate(`${month}-01`, { month: 'long', year: 'numeric' })} status={t(kindLabels[kind])} forecast={kind === 'future'}
    canPrevious={month > first} canNext={month < last} onPrevious={() => onMonth(addMonths(month, -1))} onNext={() => onMonth(addMonths(month, 1))}
    previousLabel={t("Mese precedente")} nextLabel={t("Mese successivo")} onToday={month !== monthOf(today) ? () => onMonth(monthOf(today)) : undefined} />;
}

const styles = StyleSheet.create({
  root: { gap: spacing.xs },
  bar: { flexDirection: 'row', alignItems: 'center', alignSelf: 'center', width: '100%', maxWidth: 380 },
  arrow: { margin: 0 },
  // Two slots of the same width flank the arrows: «Oggi» fills the right one, so the month stays centred and the bar symmetric.
  slot: { width: 40, minHeight: 40, alignItems: 'center', justifyContent: 'center' },
  title: { alignItems: 'center', flex: 1, minWidth: 0 },
  capitalize: { textTransform: 'capitalize' },
});
