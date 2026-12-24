import { useLayoutEffect, useRef, type ComponentRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from 'react-native-paper';

const sparks = 36;
const duration = 1300;

// Coins and pills flying out of the middle of the card, once, with a wave behind them. Decoration only: the caller
// leaves it out with reduced motion.
export function EggBurst() {
  const { colors } = useTheme();
  const root = useRef<ComponentRef<typeof View>>(null);
  useLayoutEffect(() => {
    const node = root.current as unknown as HTMLElement | null;
    if (!node || typeof node.animate !== 'function') return undefined;
    const reach = Math.max(180, Math.min(node.clientWidth / 2, 420));
    const running = Array.from(node.children).map((child, i) => {
      if (i === 0) return child.animate([{ transform: 'scale(0)', opacity: 0.5 }, { transform: 'scale(9)', opacity: 0 }], { duration: 900, easing: 'cubic-bezier(0.05, 0.7, 0.1, 1)', fill: 'both' });
      // Golden angle: an even spread without random numbers.
      const angle = i * 2.39996, far = reach * (0.45 + 0.55 * ((i * 7) % 11) / 10);
      const x = Math.cos(angle) * far, y = Math.sin(angle) * far * 0.6;
      return child.animate([
        { transform: 'translate(0, 0) scale(0) rotate(0deg)', opacity: 1 },
        { transform: `translate(${x * 0.8}px, ${y * 0.8 - 30}px) scale(1) rotate(${i * 40}deg)`, opacity: 1, offset: 0.45 },
        { transform: `translate(${x}px, ${y + 70}px) scale(0.6) rotate(${i * 80}deg)`, opacity: 0 },
      ], { duration, delay: (i % 4) * 40, easing: 'cubic-bezier(0.2, 0.6, 0.3, 1)', fill: 'both' });
    });
    return () => running.forEach((animation) => animation.cancel());
  }, []);
  const inks = [colors.primary, colors.tertiary, colors.secondary, colors.onPrimaryContainer];
  return (
    <View ref={root} aria-hidden pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={[styles.middle, styles.wave, { borderColor: colors.primary }]} />
      {Array.from({ length: sparks }, (_, i) => (
        <View key={i} style={[styles.middle, i % 3 === 0 ? styles.pill : styles.coin, { backgroundColor: inks[i % inks.length] }]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  middle: { position: 'absolute', left: '50%', top: '38%', opacity: 0 },
  wave: { width: 60, height: 60, marginLeft: -30, marginTop: -30, borderRadius: 30, borderWidth: 3 },
  coin: { width: 12, height: 12, marginLeft: -6, marginTop: -6, borderRadius: 6 },
  pill: { width: 7, height: 20, marginLeft: -3, marginTop: -10, borderRadius: 4 },
});
