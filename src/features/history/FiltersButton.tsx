import { Children, useState, type ReactElement, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from 'react-native-paper';
import { Button } from '../../components/Button';
import { EmptyNote } from '../../components/EmptyNote';
import { useHaptics } from '../../components/Haptics';
import { Reveal } from '../../components/Reveal';
import { SlidingPanel } from '../../components/SlidingPanel';
import { SnowPile } from '../../components/SnowPile';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { useI18n } from '../../i18n/I18nProvider';
import { glassSurface } from '../../theme/theme';
import { groupGap, layout, radius, spacing } from '../../theme/tokens';

// "Filtri" button beside the search and in Analisi, always the same (26 December, on request: no fill, no outline and no count of the filters that are on; "Azzera filtri"
// and the accent of the changed rows say it in the panel).
function FiltersButton({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const { t } = useI18n();
  const haptic = useHaptics();
  return (
    <Button mode="text" style={styles.button} contentStyle={styles.content}
      aria-expanded={open} accessibilityLabel={open ? t("Nascondi i filtri") : t("Mostra i filtri")}
      icon={({ size, color }) => <SvgIcon shape={iconShapes.filter} size={size} color={color} />} onPress={() => { haptic(); onToggle(); }}>
      {t("Filtri")}
    </Button>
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
    <Reveal><Button mode="text" style={styles.reset} onPress={onReset}
      icon={({ size, color }) => <SvgIcon shape={iconShapes.close} size={size} color={color} />}>{t("Azzera filtri")}</Button></Reveal>
  );
}

// The rows opened by "Filtri" in Spese, Abbonamenti and Analisi: the height opens and closes with a fade, so what is below slides
// instead of jumping (23 December, on request). The space above the rows is inside, so it opens and closes with them: the parent
// must not add a gap between the card and the panel. Open or closed is known only here: a tap on "Filtri" must not draw the list again.
// `card` places the button in what is above the rows. `joined`: that is a card (MonthSearchCard, corners `radius.group`: the snow settles
// on them) and the rows are its last part.
export function FiltersPanel({ active, joined = false, onReset, card, children }: { active: number; joined?: boolean; onReset: () => void; card: (button: ReactElement, open: boolean) => ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <View>
      {card(<FiltersButton open={open} onToggle={() => setOpen((now) => !now)} />, open)}
      {joined && <SnowPile radius={radius.group} />}
      <SlidingPanel open={open}><PanelRows active={active} joined={joined} onReset={onReset}>{children}</PanelRows></SlidingPanel>
    </View>
  );
}
// One card with a line per filter. `joined`: the last part of the card above it (MonthSearchCard), a hair apart.
function PanelRows({ active, joined, onReset, children }: { active: number; joined: boolean; onReset: () => void; children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={joined ? styles.joined : styles.panel}>
      <View style={[styles.lines, joined && styles.joinedLines, glassSurface(colors)]}>
        {Children.toArray(children).map((line, index) => <View key={index} style={index > 0 && [styles.line, { borderTopColor: colors.outlineVariant }]}>{line}</View>)}
      </View>
      <ResetFiltersButton active={active} onReset={onReset} />
    </View>
  );
}

const styles = StyleSheet.create({
  reset: { alignSelf: 'center', marginTop: spacing.xs, borderRadius: radius.pill },
  panel: { paddingTop: spacing.md },
  joined: { paddingTop: groupGap },
  lines: { borderRadius: radius.group, overflow: 'hidden' },
  joinedLines: { borderTopLeftRadius: radius.groupInner, borderTopRightRadius: radius.groupInner },
  line: { borderTopWidth: 1 },
  // A pill: the hover layer follows the round corners of the card around it (26 December, on request: it looked square).
  button: { height: layout.minTouch, borderRadius: radius.pill },
  content: { height: layout.minTouch, minHeight: 0, paddingHorizontal: spacing.xs },
});
