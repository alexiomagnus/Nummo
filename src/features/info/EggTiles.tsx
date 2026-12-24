import { useLayoutEffect, useRef, useState, type ComponentRef, type RefObject } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from 'react-native-paper';
import { radius } from '../../theme/tokens';
import { holdDuration, type EggPhase } from './useEasterEgg';

const tile = 40;
const gap = 3;
const appear = 260;
type Grid = { cols: number; rows: number; left: number; top: number; distances: number[] };

// The easter egg of the Nummo card (24 December, on request, in place of a trembling mark with confetti): while it is held, the
// cells of a minefield cover the card one after the other from the finger outwards, all of them by the end of the hold; then a
// wave from the same point flips them away. Let go earlier and they fade. Decoration only: the caller leaves it out with reduced motion.
export function EggTiles({ phase, point }: { phase: EggPhase; point: RefObject<{ x: number; y: number }> }) {
  const { colors } = useTheme();
  const root = useRef<ComponentRef<typeof View>>(null);
  const [grid, setGrid] = useState<Grid | null>(null);
  const done = phase === 'burst' || phase === 'unlocked';
  useLayoutEffect(() => {
    const node = root.current as unknown as HTMLElement | null;
    if (phase !== 'holding' || !node) return;
    const box = node.getBoundingClientRect(), step = tile + gap;
    const cols = Math.ceil(box.width / step), rows = Math.ceil(box.height / step);
    const left = (box.width - cols * step + gap) / 2, top = (box.height - rows * step + gap) / 2;
    const x = point.current.x - box.left, y = point.current.y - box.top;
    const raw = Array.from({ length: cols * rows }, (_, i) =>
      Math.hypot(left + (i % cols) * step + tile / 2 - x, top + Math.floor(i / cols) * step + tile / 2 - y));
    const far = Math.max(...raw);
    setGrid({ cols, rows, left, top, distances: raw.map((value) => value / far) });
  }, [phase, point]);
  useLayoutEffect(() => {
    const node = root.current as unknown as HTMLElement | null;
    if (!node || !grid || typeof node.animate !== 'function') return undefined;
    const cells = Array.from(node.children);
    if (phase === 'holding') {
      const running = cells.map((cell, i) => cell.animate(
        [{ opacity: 0, transform: 'scale(0.4)' }, { opacity: 0.55, transform: 'scale(1.08)', offset: 0.5 }, { opacity: 0.2, transform: 'scale(1)' }],
        { duration: appear, delay: grid.distances[i]! * (holdDuration - appear), easing: 'ease-out', fill: 'both' }));
      // Let go: fade from where they are (the styles are kept before the animations go away).
      return () => running.forEach((animation) => { try { animation.commitStyles(); } catch { /* not rendered any more */ } animation.cancel(); });
    }
    const running = cells.map((cell, i) => cell.animate(done
      ? [{ opacity: 0.2, transform: 'perspective(200px) rotateX(0deg) scale(1)' }, { opacity: 0.8, transform: 'perspective(200px) rotateX(60deg) scale(1.1)', offset: 0.35 },
        { opacity: 0, transform: 'perspective(200px) translateY(-18px) rotateX(180deg) scale(0.5)' }]
      : [{ opacity: 0 }],
    done ? { duration: 480, delay: grid.distances[i]! * 520, easing: 'cubic-bezier(0.2, 0, 0, 1)', fill: 'both' } : { duration: 200, fill: 'forwards' }));
    return () => running.forEach((animation) => animation.cancel());
  }, [grid, phase, done]);
  return (
    <View ref={root} aria-hidden pointerEvents="none" style={StyleSheet.absoluteFill}>
      {grid?.distances.map((_, i) => (
        <View key={i} style={[styles.tile, { backgroundColor: colors.primary,
          left: grid.left + (i % grid.cols) * (tile + gap), top: grid.top + Math.floor(i / grid.cols) * (tile + gap) }]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { position: 'absolute', width: tile, height: tile, borderRadius: radius.groupInner, opacity: 0 },
});
