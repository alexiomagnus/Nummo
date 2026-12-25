import { useState, type ReactElement, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { GlassCardTheme } from '../../components/GlassCardTheme';
import { glassSurface } from '../../theme/theme';
import { ListGroup } from '../../components/ActionList';
import { Button } from '../../components/Button';
import { EmptyNote } from '../../components/EmptyNote';
import { useHaptics } from '../../components/Haptics';
import { Reveal } from '../../components/Reveal';
import { SlidingPanel } from '../../components/SlidingPanel';
import { SnowPile } from '../../components/SnowPile';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { useI18n } from '../../i18n/I18nProvider';
import { transition } from '../../theme/motion';
import { layout, motion, radius, spacing } from '../../theme/tokens';
import { useSizeClass } from '../../theme/useSizeClass';

// "Filtri" button of Spese and Abbonamenti on phones, beside the search: tonal when filters are on ("Filtri • n") or the panel is
// open. As tall as the visible box of the search field next to it: its 56 dp include 6 dp above the outline (the label notch),
// so the box is `fieldBoxHeight` (50), the border inside (ListsPage does the same for "Aggiungi").
function FiltersButton({ active, open, onToggle }: { active: number; open: boolean; onToggle: () => void }) {
  const { t } = useI18n();
  const haptic = useHaptics();
  return (
    <Button mode={active > 0 || open ? 'contained-tonal' : 'outlined'} style={[styles.button, buttonFade]} contentStyle={styles.content}
      aria-expanded={open} accessibilityLabel={open ? t("Nascondi i filtri") : t("Mostra i filtri")}
      icon={({ size, color }) => <SvgIcon shape={iconShapes.filter} size={size} color={color} />} onPress={() => { haptic(); onToggle(); }}>
      {active > 0 ? t("Filtri • {p0}", { p0: active }) : t("Filtri")}
    </Button>
  );
}

// The fill and the outline cross-fade as the button turns tonal, along with the panel.
const buttonFade = transition(['background-color', 'border-color', 'border-width'], motion.long);

export function FilterSummary({ entries }: { entries: readonly (readonly [string, string | undefined, string | ReactElement])[] }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const desktop = useSizeClass() === 'expanded';
  const active = entries.filter(([, value]) => value !== undefined);
  if (active.length === 0) return null;
  return (
    <View role="group" accessibilityLabel={t("Filtri attivi")} style={[styles.summary, desktop && styles.summaryDesktop]}>
      {active.map(([label, value, icon]) => (
        <View key={label} style={[styles.summaryRow, desktop && styles.summaryRowDesktop]}>
          {typeof icon === 'string' ? <View style={[styles.summaryIcon, { backgroundColor: colors.secondaryContainer }]}>
            <SvgIcon shape={icon} size={16} color={colors.onSecondaryContainer} />
          </View> : icon}
          <Text variant="bodyMedium" style={[styles.summaryText, !desktop && styles.summaryTextMobile, { color: colors.onSurfaceVariant }]}>
            <Text style={{ color: colors.onSurface, fontWeight: '600' }}>{label}</Text>{' • '}{value}
          </Text>
        </View>
      ))}
    </View>
  );
}

// Nothing to list in Uscite, as in Analisi (24 December, on request, in place of a plain row): why, and what to do about it.
// `search`: there is something, but not for this search.
export function EmptyHistoryResults({ message, hint, search = false }: { message: string; hint: string; search?: boolean }) {
  return <EmptyNote icon={search ? iconShapes.search : iconShapes.list} title={message} text={hint} />;
}

// "Azzera filtri" under the rows of the filters panel: shown only while a filter is on, puts every choice back to its default.
function ResetFiltersButton({ active, onReset }: { active: number; onReset: () => void }) {
  const { t } = useI18n();
  if (active === 0) return null;
  return (
    <Reveal><Button mode="contained-tonal" style={styles.reset} onPress={onReset}
      icon={({ size, color }) => <SvgIcon shape={iconShapes.close} size={size} color={color} />}>{t("Azzera filtri")}</Button></Reveal>
  );
}

// The rows opened by "Filtri" in Spese, Abbonamenti and Analisi: the height opens and closes with a fade, so what is below slides
// instead of jumping (23 December, on request). The space above the rows is inside, so it opens and closes with them: the parent
// must not add a gap between the card and the panel. Open or closed is known only here: a tap on "Filtri" must not draw the list again.
// `card` places the button in the card above the rows (corners `radius.group`: the snow settles on them).
export function FiltersPanel({ active, onReset, card, children }: { active: number; onReset: () => void; card: (button: ReactElement, open: boolean) => ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <View>
      {card(<FiltersButton active={active} open={open} onToggle={() => setOpen((now) => !now)} />, open)}
      <SnowPile radius={radius.group} />
      <SlidingPanel open={open}><PanelRows active={active} onReset={onReset}>{children}</PanelRows></SlidingPanel>
    </View>
  );
}
function PanelRows({ active, onReset, children }: { active: number; onReset: () => void; children: ReactNode }) {
  return (
    <View style={styles.panel}>
      <ListGroup>{children}</ListGroup>
      <ResetFiltersButton active={active} onReset={onReset} />
    </View>
  );
}

// The search and "Filtri" in a glass card (4 December, on request), as the filters of Analisi. The outlined field takes its fill and its label
// notch from the card's colour, as inside a ListGroup.
export function SearchCard({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return <GlassCardTheme><View style={[styles.searchCard, glassSurface(colors)]}>{children}</View></GlassCardTheme>;
}

export const filtersStyles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.md },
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
  panel: { paddingTop: spacing.md },
  button: { height: layout.fieldBoxHeight, borderRadius: radius.input },
  content: { height: layout.fieldBoxHeight - 2, minHeight: 0, paddingHorizontal: spacing.xs },
});
