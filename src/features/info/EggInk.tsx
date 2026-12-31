import { useLayoutEffect, useRef, type ComponentRef, type ReactNode, type RefObject } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from 'react-native-paper';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { eggCard } from '../../theme/themeTransition';
import { radius, spacing } from '../../theme/tokens';
import { eggChip } from './openEggs';
import { holdDuration, type EggPhase } from './useEasterEgg';

const dryDuration = 320;

// A blot around (x, y) with an uneven edge, as an SVG path. `wave`: how far the edge strays from `size`, less on a small one.
function blot(x: number, y: number, size: number, wave: number, time: number): string {
  const stray = Math.min(wave, size * 0.2);
  const points = Array.from({ length: 180 }, (_, index) => {
    const angle = index / 180 * Math.PI * 2;
    const reach = Math.max(0, size + stray * (Math.sin(angle * 5 + time / 240) * 0.6 + Math.sin(angle * 3 - time / 330) * 0.4));
    return `${(x + Math.cos(angle) * reach).toFixed(1)} ${(y + Math.sin(angle) * reach).toFixed(1)}`;
  });
  return `M${points.join('L')}Z`;
}

// The easter egg of the Nummo card (27 December, chosen among six animations; before, the cells of a minefield): while it is held, ink
// spreads from the finger and turns the colours of the card over; at the end the card opens from the same point on the three easter eggs.
// Let go earlier and the ink draws back. `children`: the card. Decoration only: the caller leaves it out with reduced motion.
export function EggInk({ phase, point, ink, inkStyle, children }: { phase: EggPhase; point: RefObject<{ x: number; y: number }>;
  // The content of the card once more, in the colours it has on the ink.
  ink: ReactNode; inkStyle: StyleProp<ViewStyle>; children: ReactNode }) {
  const { colors } = useTheme();
  const card = useRef<ComponentRef<typeof View>>(null);
  const layer = useRef<ComponentRef<typeof View>>(null);
  // How much of the hold is done (0-1).
  const spread = useRef(0);
  const done = phase === 'burst' || phase === 'unlocked';
  useLayoutEffect(() => {
    const cardNode = card.current as unknown as HTMLElement | null, inkNode = layer.current as unknown as HTMLElement | null;
    if (!cardNode || !inkNode || (phase === 'idle' && spread.current === 0)) return undefined;
    const { left, top, width, height } = cardNode.getBoundingClientRect();
    const x = point.current.x - left, y = point.current.y - top;
    const far = Math.hypot(Math.max(x, width - x), Math.max(y, height - y));
    const beyond = Math.ceil(far * 2 + 100);
    const started = performance.now(), from = phase === 'holding' ? 0 : spread.current;
    let request = 0;
    const draw = (time: number) => {
      const elapsed = Math.max(0, time - started);
      const now = done ? 1 : phase === 'holding' ? Math.min(1, elapsed / holdDuration) : Math.max(0, from - elapsed / dryDuration);
      spread.current = now;
      inkNode.style.clipPath = now === 0 ? 'circle(0)' : now === 1 ? 'none'
        : `path("${blot(x, y, now ** 1.35 * (far + 16), 16 * Math.sin(now * Math.PI) + 3 * now, time)}")`;
      const open = done ? Math.min(1, Math.max(0, elapsed - (phase === 'unlocked' ? eggCard.pause : 0)) / eggCard.duration) : 0;
      // Still fast when it leaves the card: slowing down at the end read as a stop before the choice.
      // The outer edge stays beyond the blot: drawn on the card's own, it left a thin line where the size is not a whole pixel.
      if (open > 0) cardNode.style.clipPath = `path(evenodd, "M${-beyond} ${-beyond}H${width + beyond}V${height + beyond}H${-beyond}Z${blot(x, y, open ** 1.8 * (far + 20), 14, time)}")`;
      if (done ? open < 1 : phase === 'holding' ? now < 1 : now > 0) request = requestAnimationFrame(draw);
    };
    draw(started);
    return () => cancelAnimationFrame(request);
  }, [phase, done, point]);
  return (
    // While the card opens the rest of the page leaves (GlobalStyle), so that only the icons are left when the choice comes in.
    <View {...(done ? { dataSet: { eggOpen: phase === 'unlocked' ? 'late' : 'now' } } as object : null)}>
      {done && <View aria-hidden style={[StyleSheet.absoluteFill, styles.eggs]}>
        {/* The same tiles as in the strips, where they go next (openEggs). */}
        {([['minesweeper', iconShapes.mine], ['snake', iconShapes.snake], ['spectrum', iconShapes.spectrum]] as const).map(([egg, icon]) =>
          <View key={egg} {...eggChip(egg)} style={[styles.chip, { backgroundColor: colors.primaryContainer }]}><SvgIcon shape={icon} size={32} color={colors.onPrimaryContainer} /></View>)}
      </View>}
      <View ref={card}>
        {children}
        <View ref={layer} aria-hidden pointerEvents="none" style={[StyleSheet.absoluteFill, inkStyle, { backgroundColor: colors.primary }, hidden]}>{ink}</View>
      </View>
    </View>
  );
}

const hidden = { clipPath: 'circle(0)' } as ViewStyle;
const styles = StyleSheet.create({
  eggs: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xxxl },
  chip: { width: 60, height: 60, borderRadius: radius.control, alignItems: 'center', justifyContent: 'center' },
});
