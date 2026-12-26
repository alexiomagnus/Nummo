import { useState, type ReactElement, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from 'react-native-paper';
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

// "Filtri" button of Spese and Abbonamenti on phones, beside the search: in the colour of the changed rows when filters are on
// ("Filtri • n"), tonal when only the panel is open. The filters are not written out: the rows say them (26 December, on request). `plain`: no outline, in a box of its own (MonthSearchCard).
// As tall as the visible box of the search field next to it: `fieldBoxHeight`.
function FiltersButton({ active, open, plain, onToggle }: { active: number; open: boolean; plain: boolean; onToggle: () => void }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const haptic = useHaptics();
  return (
    <Button mode={active > 0 || open ? 'contained-tonal' : plain ? 'text' : 'outlined'} {...(active > 0 && { buttonColor: colors.primaryContainer, textColor: colors.onPrimaryContainer })} style={[styles.button, buttonFade]} contentStyle={styles.content}
      aria-expanded={open} accessibilityLabel={open ? t("Nascondi i filtri") : t("Mostra i filtri")}
      icon={({ size, color }) => <SvgIcon shape={iconShapes.filter} size={size} color={color} />} onPress={() => { haptic(); onToggle(); }}>
      {active > 0 ? t("Filtri • {p0}", { p0: active }) : t("Filtri")}
    </Button>
  );
}

// The fill and the outline cross-fade as the button turns tonal, along with the panel.
const buttonFade = transition(['background-color', 'border-color', 'border-width'], motion.long);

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
    <Reveal><Button mode="outlined" style={styles.reset} onPress={onReset}
      icon={({ size, color }) => <SvgIcon shape={iconShapes.close} size={size} color={color} />}>{t("Azzera filtri")}</Button></Reveal>
  );
}

// The rows opened by "Filtri" in Spese, Abbonamenti and Analisi: the height opens and closes with a fade, so what is below slides
// instead of jumping (23 December, on request). The space above the rows is inside, so it opens and closes with them: the parent
// must not add a gap between the card and the panel. Open or closed is known only here: a tap on "Filtri" must not draw the list again.
// `card` places the button in the card above the rows (corners `radius.group`: the snow settles on them).
export function FiltersPanel({ active, plain = false, onReset, card, children }: { active: number; plain?: boolean; onReset: () => void; card: (button: ReactElement, open: boolean) => ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <View>
      {card(<FiltersButton active={active} open={open} plain={plain} onToggle={() => setOpen((now) => !now)} />, open)}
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

// The search and "Filtri" in a glass card (4 December, on request), as the filters of Analisi. The outlined button takes its fill
// from the card's colour, as inside a ListGroup.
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
  searchCard: { gap: spacing.md, borderRadius: radius.group, padding: spacing.md },
  // Oval, like the other pills of the app (4 December, on request).
  reset: { alignSelf: 'stretch', marginTop: spacing.md, borderRadius: radius.pill },
  panel: { paddingTop: spacing.md },
  button: { height: layout.fieldBoxHeight, borderRadius: radius.input },
  content: { height: layout.fieldBoxHeight - 2, minHeight: 0, paddingHorizontal: spacing.xs },
});
