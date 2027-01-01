import { useState, type ReactNode } from 'react';
import { View, type ViewStyle } from 'react-native';
import { transitions } from '../theme/motion';
import { motion, radius, spacing } from '../theme/tokens';
import { useReducedMotion } from '../theme/useSizeClass';
import { usePresence } from './Overlay';

// Two contents that take turns in one place (1 January 2027, on request: "più smooth e naturale"). One box goes from one height to the other
// in a single movement, while the old content fades where it is and the new one surfaces over it. As two `Disclosure`, one above the other, each
// squeezed its content at its own pace and the page below went up and down again. The start is soft, for the distance is long.
const swapMs = 480;
const swapEasing = [0.4, 0, 0.1, 1] as const;
const leaveMs = 180;
const resize = transitions([['height', swapMs, swapEasing]]);
// The new content is there before the old one has gone: with the slow start of the box the cards vanished for a moment.
const enter = transitions([['opacity', 260, motion.easing], ['transform', swapMs, swapEasing]]);
const leave = transitions([['opacity', leaveMs, [0.4, 0, 0.6, 1]]]);

export function SwapBox({ second, first, other }: { second: boolean; first: ReactNode; other: ReactNode }) {
  const [heights, setHeights] = useState<readonly [number, number]>([0, 0]);
  const height = heights[second ? 1 : 0];
  const measure = (index: 0 | 1) => (value: number) => setHeights((old) => old[index] === value ? old : index ? [old[0], value] : [value, old[1]]);
  // Until the incoming content is measured the box keeps the height it had.
  const held = height || heights[second ? 0 : 1];
  const animate = !useReducedMotion();
  // The cards keep their round corners against the moving edge.
  return <View style={[{ position: 'relative', overflow: 'hidden', borderRadius: radius.group }, held > 0 && { height: held }, animate && resize]}>
    <Layer open={!second} placed={held > 0} onHeight={measure(0)}>{first}</Layer>
    <Layer open={second} placed={held > 0} onHeight={measure(1)}>{other}</Layer>
  </View>;
}

function Layer({ open, placed, onHeight, children }: { open: boolean; placed: boolean; onHeight: (height: number) => void; children: ReactNode }) {
  const animate = !useReducedMotion();
  // What is there from the start does not move.
  const [still, setStill] = useState(open);
  if (still && !open) setStill(false);
  const { mounted, shown } = usePresence(open, leaveMs, animate);
  if (!mounted) return null;
  const visible = shown || still;
  return <View {...{ inert: open ? undefined : true }} aria-hidden={open ? undefined : true} onLayout={(event) => onHeight(event.nativeEvent.layout.height)}
    style={[placed && { position: 'absolute', top: 0, left: 0, right: 0 }, { opacity: visible ? 1 : 0, transform: [{ translateY: open && !visible ? spacing.md : 0 }] } as ViewStyle, animate && (open ? enter : leave)]}>
    {children}
  </View>;
}
