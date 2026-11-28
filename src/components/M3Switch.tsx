import { StyleSheet, View } from 'react-native';
import { useTheme } from 'react-native-paper';
import { fillTransition, transitions } from '../theme/motion';
import { motion, radius } from '../theme/tokens';
import { SvgIcon, iconShapes } from './SvgIcon';

const handleTransition = transitions([['transform', motion.short + 50], ['background-color', motion.short]]);

// Material 3 switch with icons (visual only: the parent row owns press handling and accessibility), as in Morphe (26 November,
// on request): 52×32 track, a 24 px handle in both states, a check when on and a cross when off, so the state reads from the
// shape too. Off: outlined, nearly transparent track, handle in the outline colour; on: filled track, light handle.
// The handle only moves (transform), the colours cross-fade with a CSS transition.
export function M3Switch({ value, disabled }: { value: boolean; disabled?: boolean }) {
  const { colors } = useTheme();
  // Handle box (24 px) at x = 0 / 20 inside the 48 px content area (track 52 minus the 2 px borders).
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants"
      style={[styles.track, fillTransition, {
        backgroundColor: value ? colors.primary : 'transparent',
        borderColor: value ? colors.primary : colors.outline,
        opacity: disabled ? 0.38 : 1,
      }]}>
      <View style={[styles.handle, handleTransition, {
        backgroundColor: value ? colors.onPrimary : colors.outline,
        transform: [{ translateX: value ? 20 : 0 }],
      }]}>
        <SvgIcon shape={value ? iconShapes.check : iconShapes.close} size={16} color={value ? colors.primary : colors.surfaceVariant} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  track: { width: 52, height: 32, borderRadius: radius.pill, borderWidth: 2 },
  handle: { position: 'absolute', left: 2, top: 2, width: 24, height: 24, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
});
