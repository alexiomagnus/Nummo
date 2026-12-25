import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { IconButton, Text, useTheme } from 'react-native-paper';
import { useFittingText } from '../../components/fittingText';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { addMonths, monthKind, monthOf, type Month } from '../../domain/funds';
import { useI18n } from '../../i18n/I18nProvider';
import { useSizeClass } from '../../theme/useSizeClass';
import { layout, spacing } from '../../theme/tokens';

type StepProps = {
  // `shortTitle` replaces the title where it does not fit on one line (narrow screen, large system text).
  title: string; shortTitle?: string; status: string; forecast?: boolean;
  canPrevious: boolean; canNext: boolean; onPrevious: () => void; onNext: () => void;
  previousLabel: string; nextLabel: string;
  // Shown (right of the arrows, in a slot as wide as the empty one on the left) when the bar is not on the current period.
  onToday?: () => void;
};

// "< period >" bar, without a card: an arrow on each side of the title with its status line under it, "Oggi" in the slot to the right
// of the arrows. Shared by Uscite (months) and Analisi (week, month, year). Larger than it was (29 November, on request: the arrows and the
// title were too small): 48 dp arrows with a 24 dp icon, the large title at every size.
export function StepBar({ title, shortTitle, status, forecast = false, canPrevious, canNext, onPrevious, onNext, previousLabel, nextLabel, onToday }: StepProps) {
  const { t } = useI18n();
  const { colors } = useTheme();
  // From medium up the bar is larger: a wider bar, 64 dp arrows with a 32 dp icon, a headline title (29 November, on request).
  // Only where the bar itself has room for it: beside the total of Analisi at 1024 dp the large arrows and slots left the
  // title a few letters ("Di…", 19 December, on request), so a narrower bar keeps the phone sizes.
  const [width, setWidth] = useState<number | null>(null);
  const wide = useSizeClass() !== 'compact' && (width === null || width >= wideStepBarFrom);
  const variant = wide ? 'headlineMedium' : 'titleLarge';
  const shown = useFittingText(shortTitle ? [title, shortTitle] : [title], { variant, style: styles.capitalize });
  // "Oggi" keeps its room on both sides even when absent, so the title never moves and the bar stays symmetric at any text size.
  const today = (visible: boolean) => <Text variant="labelLarge" numberOfLines={1} {...(visible ? { accessibilityRole: 'button', onPress: onToday } : { 'aria-hidden': true })}
    style={[{ color: colors.primary, fontSize: wide ? 16 : undefined }, !visible && styles.unseen]}>{t("Oggi")}</Text>;
  return (
    <View style={styles.root} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      <View style={[styles.bar, wide && styles.barWide]}>
        <View style={[styles.slot, wide && styles.slotWide]}>{today(false)}</View>
        <IconButton size={wide ? 32 : 24} style={[styles.arrow, wide && styles.arrowWide]} disabled={!canPrevious} accessibilityLabel={previousLabel} onPress={onPrevious}
          icon={({ size, color }) => <SvgIcon shape={iconShapes.chevronLeft} size={size} color={color} />} />
        <View style={styles.title} aria-live="polite" onLayout={shown.onLayout}>
          {shown.probes}
          <Text variant={shown.fits ? variant : 'titleMedium'} numberOfLines={1} style={styles.capitalize}>{shown.text}</Text>
          <Text variant={wide ? "titleSmall" : "labelLarge"} style={{ textAlign: 'center', color: forecast ? colors.tertiary : colors.onSurfaceVariant }}>{status}</Text>
        </View>
        <IconButton size={wide ? 32 : 24} style={[styles.arrow, wide && styles.arrowWide]} disabled={!canNext} accessibilityLabel={nextLabel} onPress={onNext}
          icon={({ size, color }) => <SvgIcon shape={iconShapes.chevronRight} size={size} color={color} />} />
        <View style={[styles.slot, wide && styles.slotWide]}>
          {today(onToday !== undefined)}
        </View>
      </View>
    </View>
  );
}

const kindLabels = { past: 'Mese concluso', current: 'Mese in corso', future: 'Previsione' } as const;

type Props = {
  month: Month; onMonth: (month: Month) => void; first: Month; last: Month; today: string;
};

// "< mese >" bar of the Uscite page (Spese and Abbonamenti).
export function MonthBar({ month, onMonth, first, last, today }: Props) {
  const { t, formatDate } = useI18n();
  const kind = monthKind(month, today);
  return <StepBar title={formatDate(`${month}-01`, { month: 'long', year: 'numeric' })} shortTitle={formatDate(`${month}-01`, { month: 'short', year: 'numeric' })} status={t(kindLabels[kind])} forecast={kind === 'future'}
    canPrevious={month > first} canNext={month < last} onPrevious={() => onMonth(addMonths(month, -1))} onNext={() => onMonth(addMonths(month, 1))}
    previousLabel={t("Mese precedente")} nextLabel={t("Mese successivo")} onToday={month !== monthOf(today) ? () => onMonth(monthOf(today)) : undefined} />;
}

// Narrowest bar that keeps the large sizes: 2 × 64 slots and 2 × 64 arrows, plus a long month ("Settembre 2026") as a headline.
const wideStepBarFrom = 500;

const styles = StyleSheet.create({
  root: { gap: spacing.xs },
  bar: { flexDirection: 'row', alignItems: 'center', alignSelf: 'center', width: '100%', maxWidth: 420 },
  barWide: { maxWidth: 640 },
  arrow: { margin: 0, width: layout.minTouch, height: layout.minTouch },
  arrowWide: { width: 64, height: 64, borderRadius: 32 },
  slotWide: { minWidth: 64, minHeight: 64 },
  // Two slots of the same width flank the arrows: "Oggi" fills the right one, so the month stays centred and the bar symmetric.
  slot: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  title: { alignItems: 'center', flex: 1, minWidth: 0 },
  unseen: { opacity: 0 },
  capitalize: { textTransform: 'capitalize' },
});
