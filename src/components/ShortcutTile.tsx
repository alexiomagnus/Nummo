import { StyleSheet } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { transition } from '../theme/motion';
import { motion, radius, spacing, stateOpacity } from '../theme/tokens';
import { StateLayerPressable } from './StateLayerPressable';
import { SvgIcon } from './SvgIcon';

// A shortcut of Nuova spesa when there are four on a phone: icon above, label below, all in one row of equal columns (29 December, on request, chosen
// among six drawings; on two rows they pushed "Salva spesa" under the navigation). The colours are those of the pills they replace.
export function ShortcutTile({ icon, label, tone, disabled, dialog, accessibilityLabel, onPress }: {
  icon: string; label: string; tone: 'tonal' | 'filled' | 'tertiary' | 'outlined'; disabled?: boolean; dialog?: boolean; accessibilityLabel?: string; onPress: () => void;
}) {
  const { colors } = useTheme();
  const [fill, ink] = tone === 'outlined' ? [colors.background, colors.primary]
    : disabled ? [colors.surfaceDisabled, colors.onSurfaceDisabled]
    : tone === 'filled' ? [colors.primary, colors.onPrimary] : tone === 'tertiary' ? [colors.tertiaryContainer, colors.onTertiaryContainer]
    : [colors.secondaryContainer, colors.onSecondaryContainer];
  return (
    <StateLayerPressable layerColor={ink} radius={radius.input} accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} aria-haspopup={dialog ? 'dialog' : undefined}
      disabled={disabled} onPress={onPress}
      style={[styles.tile, { backgroundColor: fill, borderColor: tone === 'outlined' ? ink : 'transparent' }, tone === 'outlined' && disabled && styles.off]}>
      <SvgIcon shape={icon} size={20} color={ink} />
      <Text variant="labelMedium" numberOfLines={1} style={[styles.label, { color: ink }]}>{label}</Text>
    </StateLayerPressable>
  );
}

const styles = StyleSheet.create({
  tile: { minWidth: 0, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 2, paddingHorizontal: spacing.xs, borderRadius: radius.input, borderWidth: 1,
    ...transition(['background-color', 'border-color'], motion.long) },
  label: { maxWidth: '100%', textAlign: 'center' },
  off: { opacity: stateOpacity.disabled },
});
