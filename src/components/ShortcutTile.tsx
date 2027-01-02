import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { transition } from '../theme/motion';
import { glassSurface } from '../theme/theme';
import { motion, radius, spacing } from '../theme/tokens';
import { StateLayerPressable } from './StateLayerPressable';
import { SvgIcon } from './SvgIcon';

// A shortcut of Nuova spesa when there are three or four on a phone (29 and 30 December, on request, chosen among six drawings): only its icon, on the surface
// of the fields. What is on (`selected`: a trip, a group) takes the main colour and keeps its size (2 January 2027, on request: it widened with
// its name); the form writes the name above "Salva spesa". `dialog`: a tap opens a choice or a screen. As four tiles, each with the colours of the pill it replaced, they looked unrelated.
// `tint`: a colour of its own (1 January 2027, on request): "AI" always, "Template" that of the card in use.
// `named`: where there is room the name is always there, and all stay as long as one another (1 January 2027, on request: the coloured pills of the
// desktop did not match these). The name alone, without icon, arrow or cross (2 January 2027, on request). `tight`: little room, less padding.
export function ShortcutTile({ icon, label, selected = false, disabled, dialog, named = false, tight = false, tint, style, accessibilityLabel, onPress }: {
  icon: string; label: string; selected?: boolean; disabled?: boolean; dialog?: boolean; named?: boolean; tight?: boolean; tint?: Readonly<{ background: string; label: string }>; style?: StyleProp<ViewStyle>; accessibilityLabel?: string; onPress: () => void;
}) {
  const { colors } = useTheme();
  const ink = selected ? colors.onPrimary : tint?.label ?? colors.onSurface;
  return (
    <StateLayerPressable layerColor={ink} radius={radius.pill} accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} aria-haspopup={dialog ? 'dialog' : undefined}
      disabled={disabled} onPress={onPress}
      style={[styles.tile, glassSurface(colors), tint && { backgroundColor: tint.background, borderColor: tint.background }, selected && { backgroundColor: colors.primary, borderColor: colors.primary }, named && [styles.named, tight && styles.tight], disabled && styles.off, style]}>
      {named ? <Text variant="labelLarge" numberOfLines={1} style={[styles.name, { color: ink }]}>{label}</Text> : <SvgIcon shape={icon} size={20} color={ink} />}
    </StateLayerPressable>
  );
}

const styles = StyleSheet.create({
  tile: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0, minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm,
    ...transition(['background-color', 'border-color', 'opacity'], motion.long) },
  named: { paddingHorizontal: spacing.md },
  tight: { paddingHorizontal: spacing.sm, gap: spacing.xs },
  name: { flexShrink: 1, minWidth: 0 },
  // Off but still visible ("Dividi" while a trip is chosen).
  off: { opacity: 0.5 },
});
