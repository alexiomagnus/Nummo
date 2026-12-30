import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { mixColors } from '../theme/palette';
import { glassOf } from '../theme/theme';
import { dashedOutline, radius, spacing } from '../theme/tokens';
import { StateLayerPressable } from './StateLayerPressable';
import { SvgIcon, iconShapes } from './SvgIcon';

// The dashed card that creates a new item, last of the cards of a list (Fondi and Liste, 25 December, on request: it replaces the
// button on the title row). It belongs in the same `role="list"` as those cards: as a `data-glass-item` it takes the corners of the
// last card of the group, or of the only one (GlobalStyle).
// `inline`: it opens fields in its own place, not a dialog, and sits in a `data-glass-group` (the products of a list), which sets its
// corners; the group's own fill and outline are taken off, the dashes replace them.
export function AddCard({ label, disabled, inline, onPress }: { label: string; disabled?: boolean; inline?: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  // Opaque like the cards, halfway between them and the page (`background` is the panel's colour on desktop, see AppShell).
  const fill = mixColors(glassOf(colors).glassSolid, colors.background, 0.5);
  return (
    <View role="listitem" {...(inline ? {} : { dataSet: { glassItem: 'true' } })} style={[styles.item, inline && { backgroundColor: 'transparent', borderWidth: 0 }]}>
      <StateLayerPressable layerColor={colors.primary} accessibilityRole="button" accessibilityLabel={label} aria-haspopup={inline ? undefined : 'dialog'} disabled={disabled} onPress={onPress}
        style={[styles.press, { backgroundColor: fill, borderColor: colors.outline }]}>
        <SvgIcon shape={iconShapes.plus} size={24} color={colors.primary} />
        <Text variant="titleMedium" style={[styles.label, { color: colors.primary }]}>{label}</Text>
      </StateLayerPressable>
    </View>
  );
}

const styles = StyleSheet.create({
  item: { borderRadius: radius.group },
  // The corners set on the item, so the dashes, the state layer and the focus ring follow them.
  press: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, minHeight: 60, paddingHorizontal: spacing.lg, paddingVertical: spacing.md,
    ...dashedOutline, borderRadius: 'inherit' as unknown as number },
  label: { flexShrink: 1, textAlign: 'center' },
});
