import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { mixColors } from '../theme/palette';
import { glassOf } from '../theme/theme';
import { radius, spacing } from '../theme/tokens';
import { StateLayerPressable } from './StateLayerPressable';
import { SvgIcon, iconShapes } from './SvgIcon';

// The dashed card that creates a new item, last of the cards of a list (Fondi and Liste, 25 December, on request: it replaces the
// button on the title row). It belongs in the same `role="list"` as those cards: as a `data-glass-item` it takes the corners of the
// last card of the group, or of the only one (GlobalStyle). `large` when the list has nothing else to show.
export function AddCard({ label, disabled, large = false, onPress }: { label: string; disabled?: boolean; large?: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  // Opaque like the cards, halfway between them and the page (`background` is the panel's colour on desktop, see AppShell).
  const fill = mixColors(glassOf(colors).glassSolid, colors.background, 0.5);
  return (
    <View role="listitem" {...{ dataSet: { glassItem: 'true' } }} style={styles.item}>
      <StateLayerPressable layerColor={colors.primary} accessibilityRole="button" accessibilityLabel={label} aria-haspopup="dialog" disabled={disabled} onPress={onPress}
        style={[styles.press, large && styles.large, { backgroundColor: fill, borderColor: colors.primary }]}>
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
    borderWidth: 1.5, borderStyle: 'dashed', borderRadius: 'inherit' as unknown as number },
  large: { minHeight: 150 },
  label: { flexShrink: 1, textAlign: 'center' },
});
