import { useMemo, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, ThemeProvider, useTheme } from 'react-native-paper';
import { glassOf, glassSurface } from '../../theme/theme';
import { Button } from '../../components/Button';
import { useHaptics } from '../../components/Haptics';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { useI18n } from '../../i18n/I18nProvider';
import { layout, radius, spacing } from '../../theme/tokens';
import { useSizeClass } from '../../theme/useSizeClass';

// «Filtri» button of Spese and Abbonamenti on phones, beside the search: tonal when filters are on («Filtri | n») or the panel is
// open. As tall as the visible box of the search field next to it: its 56 dp include 6 dp above the outline (the label notch),
// so the box is `fieldBoxHeight` (50), the border inside (ListsPage does the same for «Aggiungi»).
export function FiltersButton({ active, open, onToggle }: { active: number; open: boolean; onToggle: () => void }) {
  const { t } = useI18n();
  const haptic = useHaptics();
  return (
    <Button mode={active > 0 || open ? 'contained-tonal' : 'outlined'} style={styles.button} contentStyle={styles.content}
      aria-expanded={open} accessibilityLabel={open ? t("Nascondi i filtri") : t("Mostra i filtri")}
      icon={({ size, color }) => <SvgIcon shape={iconShapes.filter} size={size} color={color} />} onPress={() => { haptic(); onToggle(); }}>
      {active > 0 ? t("Filtri\u2002|\u2002{p0}", { p0: active }) : t("Filtri")}
    </Button>
  );
}

export function FilterSummary({ entries }: { entries: readonly (readonly [string, string | undefined, string])[] }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const desktop = useSizeClass() === 'expanded';
  const active = entries.filter(([, value]) => value !== undefined);
  if (active.length === 0) return null;
  return (
    <View role="group" accessibilityLabel={t("Filtri attivi")} style={[styles.summary, desktop && styles.summaryDesktop]}>
      {active.map(([label, value, icon]) => (
        <View key={label} style={[styles.summaryRow, desktop && styles.summaryRowDesktop]}>
          <View style={[styles.summaryIcon, { backgroundColor: colors.secondaryContainer }]}>
            <SvgIcon shape={icon} size={16} color={colors.onSecondaryContainer} />
          </View>
          <Text variant="bodyMedium" style={[styles.summaryText, !desktop && styles.summaryTextMobile, { color: colors.onSurfaceVariant }]}>
            <Text style={{ color: colors.onSurface, fontWeight: '600' }}>{label}</Text>{' | '}{value}
          </Text>
        </View>
      ))}
    </View>
  );
}

// «Azzera filtri» under the rows of the filters panel: shown only while a filter is on, puts every choice back to its default.
// `flush`: the parent already spaces its children (Analisi), so the button adds no margin of its own.
export function ResetFiltersButton({ active, onReset, flush = false }: { active: number; onReset: () => void; flush?: boolean }) {
  const { t } = useI18n();
  if (active === 0) return null;
  return (
    <Button mode="contained-tonal" style={flush ? styles.resetFlush : styles.reset} onPress={onReset}
      icon={({ size, color }) => <SvgIcon shape={iconShapes.close} size={size} color={color} />}>{t("Azzera filtri")}</Button>
  );
}

// The search and «Filtri» in a glass card (4 December, on request), as the filters of Analisi. The outlined field takes its fill and its label
// notch from the card's colour, as inside a ListGroup.
export function SearchCard({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return <GlassCardTheme><View style={[styles.searchCard, glassSurface(colors)]}>{children}</View></GlassCardTheme>;
}

// The colours of what sits in a glass card: its outlined buttons and fields are filled with the card's colour, not the page's
// (the header of Analisi gave «Filtri» a darker fill than the one of Spese; 30 November, on request).
export function GlassCardTheme({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const { colors } = theme;
  const cardTheme = useMemo(() => ({ ...theme, colors: { ...colors, background: glassOf(colors).glassSolid } }), [theme, colors]);
  return <ThemeProvider theme={cardTheme}>{children}</ThemeProvider>;
}

export const filtersStyles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.md },
  panel: { gap: spacing.md },
});

const styles = StyleSheet.create({
  // The search field is 56 dp tall with 6 dp of label notch above its outline: the top padding gives those 6 back, so the card's space
  // is the same on every side of what is drawn.
  summary: { gap: spacing.xs },
  summaryDesktop: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.xl, rowGap: spacing.sm },
  summaryRowDesktop: { maxWidth: '100%' },
  summaryRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  summaryIcon: { width: 24, height: 24, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  summaryText: { flexShrink: 1, minWidth: 0 },
  summaryTextMobile: { flex: 1 },
  searchCard: { gap: spacing.md, borderRadius: radius.group, padding: spacing.md, paddingTop: spacing.md - 6 },
  // Oval, like the other pills of the app (4 December, on request).
  reset: { alignSelf: 'stretch', marginTop: spacing.md, borderRadius: radius.pill },
  resetFlush: { alignSelf: 'stretch', borderRadius: radius.pill },
  button: { height: layout.fieldBoxHeight, borderRadius: radius.input },
  content: { height: layout.fieldBoxHeight - 2, minHeight: 0, paddingHorizontal: spacing.xs },
});
