import { useEffect, useRef, type RefObject } from 'react';
import { useTheme } from 'react-native-paper';
import { useReducedMotion } from '../../theme/useSizeClass';

const bars = 21, height = 32, width = 3, gap = 3;
// Lower at the two ends.
const envelope = Array.from({ length: bars }, (_, index) => Math.sin(Math.PI * (index + 0.5) / bars));

// The wave of the dictation. It follows the volume of the voice in the app; a browser does not tell it, so there it only shows that the
// microphone is open. Drawn on the elements at each frame, without renders. Still with reduced motion.
export function VoiceWave({ level }: { level: RefObject<number | null> }) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const items = [...box.current?.children ?? []] as HTMLElement[];
    const draw = (volume: number, time: number) => items.forEach((item, index) => {
      const move = 0.55 + 0.45 * Math.sin(time / 130 + index * 1.7) * Math.sin(time / 310 + index * 0.6);
      item.style.transform = `scaleY(${Math.max(width / height, envelope[index]! * move * volume)})`;
    });
    if (reduced) { draw(0.6, 0); return undefined; }
    let frame = 0, volume = 0;
    const step = (time: number) => {
      const target = level.current === null ? 0.45 : 0.12 + 0.88 * level.current;
      volume += (target - volume) * 0.2;
      draw(volume, time);
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [level, reduced]);
  return <div ref={box} aria-hidden style={{ flex: '1 1 0', minWidth: 0, height, display: 'flex', alignItems: 'center', justifyContent: 'center', gap, overflow: 'hidden' }}>
    {envelope.map((_, index) => <div key={index} style={{ flex: 'none', width, height, borderRadius: width, backgroundColor: colors.primary, transform: `scaleY(${width / height})` }} />)}
  </div>;
}
