import { createContext, useContext, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { glassOf, glassSurface } from '../theme/theme';
import { groupGap, layout, radius, spacing } from '../theme/tokens';
import { FieldBox } from './FieldRow';
import { GlassCardTheme } from './GlassCardTheme';
import { M3Switch } from './M3Switch';
import { Spinner } from './Spinner';
import { StateLayerPressable } from './StateLayerPressable';
import { SvgIcon, iconShapes } from './SvgIcon';

// The grouped lists of the app (Impostazioni, Notifiche, Archiviazione e backup, Info, Categorie, Esercenti…), in the glass
// language (26 November, on request, after Morphe on Android): a section heading with its icon, then the rows, each a translucent
// card of its own, a little apart, the outer corners of the group large and the inner ones small (GlobalStyle, `data-glass-group`:
// every direct child of the group, and every item of a `role="list"` inside it, becomes a card). The groups of a page are stacked
// in one column, the whole width of the panel, on every size. Rows are `ActionRow` (icon, title, one line of explanation, chevron:
// the whole row presses), `ToggleRow`, `OptionRow` or `StatusRow`; other content goes in a `RowBody`.
// `join`: two groups that read as one, the first of which opens and closes (the editor of a fund): the corners where they meet are small. The second
// one is 'none' while it is alone, so its corners move with the opening.
export function ListGroup({ label, icon, plain = false, join, children, footer }: { label?: string; icon?: string; plain?: boolean; join?: 'above' | 'below' | 'none'; children: ReactNode; footer?: ReactNode }) {
  return (
    <View style={styles.group} {...({ role: 'region', 'aria-label': label } as object)}>
      {label !== undefined && (plain
        ? <Text variant="titleMedium" style={styles.plainLabel} accessibilityRole="header" aria-level={2}>{label}</Text>
        : <SectionLabel label={label} icon={icon} />)}
      <GlassCardTheme>
        <View {...{ dataSet: { glassGroup: 'true', glassJoin: join } }} style={styles.box}><InCard.Provider value>{children}</InCard.Provider></View>
      </GlassCardTheme>
      {footer}
    </View>
  );
}

// Whether a row sits directly in a card of a group (26 November, on request: the hover of "Ricorrente" did not follow the card's
// outline). A row there runs flush to the card, which clips its state layer to its own corners; inside a `RowBody` (a card with
// padding) it is false again, so a padded row keeps its own rounded layer.
const InCard = createContext(false);
export const useInCard = () => useContext(InCard);

// Rows in the outlined box of Nuova spesa's fields (Abbonamento and its options), flush to it like in a card.
export const FieldCard = ({ children }: { children: ReactNode }) =>
  <FieldBox style={styles.fieldCard}><InCard.Provider value>{children}</InCard.Provider></FieldBox>;

// Heading of a section: the icon in the accent, the name as written (not in capitals) in the muted text colour.
export function SectionLabel({ label, icon }: { label: string; icon?: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.labelRow}>
      {icon !== undefined && <SvgIcon shape={icon} size={20} color={colors.primary} />}
      <Text variant="titleSmall" style={[styles.label, { color: colors.onSurfaceVariant }]} accessibilityRole="header" aria-level={2}>{label}</Text>
    </View>
  );
}

// Rows are cards of their own now: no hairline between them. Kept so the callers stay unchanged.
export const RowDivider = () => null;

// `error`: a row that takes something away, title included.
type Tone = 'primary' | 'secondary' | 'tertiary' | 'error';
function useToneColor(tone: Tone): string {
  const { colors } = useTheme();
  return tone === 'secondary' ? colors.secondary : tone === 'tertiary' ? colors.tertiary : tone === 'error' ? colors.error : colors.primary;
}

type Content = { icon: string; tone?: Tone; title: string; subtitle?: string };
function RowContent({ icon, tone = 'primary', title, subtitle, trailing, leading }: Content & { trailing?: ReactNode; leading?: ReactNode }) {
  const { colors } = useTheme();
  const color = useToneColor(tone);
  return <>
    <View style={styles.icon}>{leading ?? <SvgIcon shape={icon} size={24} color={color} />}</View>
    <View style={styles.text}>
      <Text variant="titleMedium" style={[styles.title, tone === 'error' && { color }]}>{title}</Text>
      {subtitle ? <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{subtitle}</Text> : null}
    </View>
    {trailing}
  </>;
}

// Pressable row. `value`: the current choice, on the right before the chevron. `expanded`: it opens something under itself, and the chevron turns. `busy` shows a spinner in place of the chevron (the action is running); `disabled` dims it.
export function ActionRow({ label, disabled, busy, busyLabel, onPress, arrow = true, expanded, leading, value, ...content }: Content & { label?: string; value?: string; busyLabel?: string; disabled?: boolean; busy?: boolean; onPress: () => void; arrow?: boolean; expanded?: boolean; leading?: ReactNode }) {
  const { colors } = useTheme();
  return (
    <StateLayerPressable layerColor={colors.onSurface} role="button" aria-expanded={expanded} accessibilityLabel={label ?? content.title} disabled={disabled || busy}
      onPress={onPress} style={styles.row}>
      <RowContent {...content} leading={leading} trailing={busy
        ? <Spinner size={20} label={busyLabel ?? content.title} />
        : <>
          {value ? <Text variant="bodyLarge" style={[styles.value, { color: colors.onSurfaceVariant }]}>{value}</Text> : null}
          {arrow && <SvgIcon shape={expanded === undefined ? iconShapes.chevronRight : expanded ? iconShapes.chevronUp : iconShapes.chevronDown} size={22} color={colors.onSurfaceVariant} />}
        </>} />
    </StateLayerPressable>
  );
}

// A row that does not press as a whole, with what stands on its right (a small button, a state).
export function PlainRow({ trailing, leading, ...content }: Content & { trailing?: ReactNode; leading?: ReactNode }) {
  return <View style={styles.row}><RowContent {...content} leading={leading} trailing={trailing} /></View>;
}

// A row of "Filtri" (26 December, on request, chosen among six drawings): one low line, the name on the left and the choice on the right.
// A filter away from its default is told by its choice alone, in the accent: no filled row.
// A long choice (a category with its group) goes under the name instead of being cut.
export function FilterRow({ icon, leading, title, value, changed, disabled, label, onPress }: { icon: string; leading?: ReactNode; title: string; value: string; changed: boolean; disabled?: boolean; label: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <StateLayerPressable layerColor={colors.onSurface} radius={0} role="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} style={styles.filterRow}>
      <View style={styles.icon}>{leading ?? <SvgIcon shape={icon} size={20} color={colors.onSurfaceVariant} />}</View>
      <View style={styles.filterText}>
        <Text variant="bodyLarge">{title}</Text>
        <Text variant="bodyLarge" style={[styles.filterValue, changed ? { color: colors.primary, fontWeight: '600' } : { color: colors.onSurfaceVariant }]}>{value}</Text>
      </View>
      <SvgIcon shape={iconShapes.chevronRight} size={20} color={colors.onSurfaceVariant} />
    </StateLayerPressable>
  );
}

// A row with a switch: the whole row turns it on and off (role switch), same icon, title and line as the other rows.
export function ToggleRow({ value, onChange, disabled, ...content }: Content & { value: boolean; onChange: (value: boolean) => void; disabled?: boolean }) {
  const { colors } = useTheme();
  return (
    <StateLayerPressable layerColor={colors.onSurface} accessibilityRole="switch" aria-checked={value} aria-disabled={disabled} accessibilityLabel={content.title}
      disabled={disabled} onPress={() => onChange(!value)} style={styles.row}>
      <RowContent {...content} trailing={<M3Switch value={value} disabled={disabled} />} />
    </StateLayerPressable>
  );
}

// The same row without an action: what is true of the archive (where it is, how it is kept).
export function StatusRow(content: Content & { value?: string }) {
  const { colors } = useTheme();
  const { value, ...rest } = content;
  return (
    <View style={styles.row} role="status">
      <RowContent {...rest} trailing={value ? <Text variant="bodyLarge" selectable style={[styles.value, { color: colors.onSurfaceVariant }]}>{value}</Text> : undefined} />
    </View>
  );
}

// A setting with its choices: the title row (icon, title, optional line) and the control under it, the whole width of the card
// (connected choices, a select). Used by the pages of options (Impostazioni, Notifiche, Templates).
export function OptionRow({ children, disabled, ...content }: Content & { children: ReactNode; disabled?: boolean }) {
  return (
    <View aria-disabled={disabled} style={[styles.option, disabled && { opacity: 0.5, filter: "grayscale(1)" }]}>
      <View style={styles.optionHead}><RowContent {...content} /></View>
      {children}
    </View>
  );
}

// Content of a card of its own inside a group (a preview, a note, a form): padded like a row.
export const RowBody = ({ children, tight = false }: { children: ReactNode; tight?: boolean }) =>
  <View style={[styles.body, tight && styles.bodyTight]}><InCard.Provider value={false}>{children}</InCard.Provider></View>;

// A box that ends with the deletion of everything of its kind (Templates; Archiviazione e backup from 25 December, on request): the row it
// belongs to and, under a line, the action in the error colour across the whole width. Without `onDelete` only the row is there.
export function DeleteBox({ children, label, disabled, onDelete, style }: { children?: ReactNode; label: string; disabled?: boolean; onDelete?: () => void; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.deleteBox, glassSurface(colors), style]}>
      {children}
      {onDelete && <StateLayerPressable layerColor={colors.error} accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onDelete}
        style={[styles.deleteAll, children ? { borderTopWidth: 1, borderTopColor: glassOf(colors).glassBorder } : null]}>
        <Text variant="titleMedium" style={{ color: colors.error }}>{label}</Text>
      </StateLayerPressable>}
    </View>
  );
}

// The groups of a page, one under the other.
export function ListGrid({ children }: { children: ReactNode }) {
  return <View style={styles.grid}>{children}</View>;
}

// The disclosure row of the archived lists and funds (4 December, on request: the bare chevron and label matched nothing else): a glass card
// of the app's rows, the archive icon, the title, and the chevron on the right that turns up when it is open. Muted tones, so the archive does not
// compete with the active cards above it.
export function QuietToggle({ title, open, onPress }: { title: string; open: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <StateLayerPressable layerColor={colors.onSurface} radius={radius.group} role="button" aria-expanded={open} accessibilityLabel={title} onPress={onPress}
      style={[styles.quiet, glassSurface(colors)]}>
      <SvgIcon shape={iconShapes.archive} size={24} color={colors.onSurfaceVariant} />
      <Text variant="titleMedium" style={[styles.quietTitle, { color: colors.onSurfaceVariant }]}>{title}</Text>
      <SvgIcon shape={open ? iconShapes.chevronUp : iconShapes.chevronDown} size={22} color={colors.onSurfaceVariant} />
    </StateLayerPressable>
  );
}

// Inner padding of a row: the icon of the heading above lines up with the icons of the rows.
const rowSide = 18;

const styles = StyleSheet.create({
  filterRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 56, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  filterText: { flex: 1, minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.md },
  filterValue: { flexGrow: 1, flexShrink: 1, maxWidth: '100%', textAlign: 'right' },
  quiet: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, minHeight: 60, paddingHorizontal: rowSide, borderRadius: radius.group },
  quietTitle: { flex: 1, minWidth: 0, fontWeight: '600' },
  fieldCard: { overflow: 'hidden' },
  // The action stays at the foot of a box stretched to the height of the one beside it.
  deleteBox: { borderRadius: radius.group, overflow: 'hidden', justifyContent: 'space-between' },
  deleteAll: { minHeight: layout.controlHeight, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  grid: { flexDirection: 'column', alignItems: 'stretch', gap: spacing.xl },
  group: { minWidth: 0, gap: spacing.sm },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: rowSide + 3, minHeight: 24 },
  label: { flexShrink: 1, fontWeight: '600', letterSpacing: 0.1 },
  // A heading as written, larger (Fondi, 26 November, on request).
  plainLabel: { paddingHorizontal: spacing.sm },
  box: { gap: groupGap },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, minHeight: 68, paddingVertical: spacing.md + 2, paddingHorizontal: rowSide },
  icon: { width: 28, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, minWidth: 0, gap: 2 },
  title: { fontWeight: '600' },
  value: { flexShrink: 1, fontWeight: '500', textAlign: 'right', maxWidth: '50%' },
  option: { paddingVertical: spacing.lg, paddingHorizontal: rowSide, gap: spacing.md },
  optionHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  body: { paddingVertical: spacing.lg, paddingHorizontal: rowSide, gap: spacing.md },
  // Both axes: a bare `padding` would lose to the body's paddingVertical/paddingHorizontal (React Native's precedence).
  bodyTight: { paddingVertical: spacing.md, paddingHorizontal: spacing.md },
});
