import { StyleSheet } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { transition } from '../theme/motion';
import { glassSurface } from '../theme/theme';
import { motion, radius, spacing } from '../theme/tokens';
import { StateLayerPressable } from './StateLayerPressable';
import { SvgIcon, iconShapes } from './SvgIcon';

// A shortcut of Nuova spesa when there are three or four on a phone (29 and 30 December, on request, chosen among six drawings): only its icon, on the surface
// of the fields. What is on (`selected`: a trip, a group) widens, in the main colour, with its name and what a tap does: takes it off,
// or opens the choice (`dialog`). As four tiles, each with the colours of the pill it replaced, they looked unrelated.
export function ShortcutTile({ icon, label, selected = false, disabled, dialog, accessibilityLabel, onPress }: {
  icon: string; label: string; selected?: boolean; disabled?: boolean; dialog?: boolean; accessibilityLabel?: string; onPress: () => void;
}) {
  const { colors } = useTheme();
  const ink = selected ? colors.onPrimary : colors.onSurface;
  return (
    <StateLayerPressable layerColor={ink} radius={radius.pill} accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} aria-haspopup={dialog ? 'dialog' : undefined}
      disabled={disabled} onPress={onPress}
      style={[styles.tile, glassSurface(colors), selected && [styles.wide, { backgroundColor: colors.primary, borderColor: colors.primary }], disabled && styles.off]}>
      <SvgIcon shape={icon} size={20} color={ink} />
      {selected && <>
        <Text variant="labelLarge" numberOfLines={1} style={[styles.label, { color: ink }]}>{label}</Text>
        <SvgIcon shape={dialog ? iconShapes.chevronDown : iconShapes.close} size={18} color={ink} />
      </>}
    </StateLayerPressable>
  );
}

const styles = StyleSheet.create({
  tile: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0, minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm,
    ...transition(['flex-grow', 'background-color', 'border-color', 'opacity'], motion.long) },
  // The others keep at least 48 dp at 360.
  wide: { flexGrow: 2.7, paddingHorizontal: spacing.md },
  label: { flex: 1, minWidth: 0 },
  // Off but still visible ("Dividi" while a trip is chosen).
  off: { opacity: 0.5 },
});
