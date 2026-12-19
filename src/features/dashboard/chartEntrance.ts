import { useEffect, useState } from 'react';
import type { ViewStyle } from 'react-native';
import { motion } from '../../theme/tokens';
import { useReducedMotion } from '../../theme/useSizeClass';

// Entrance of the Analisi charts (19 December, on request: «animazione smooth» for bars, donut and blocks). One curve for all
// three, the M3 emphasized decelerate (`motion.enter`): fast at first, a long soft landing.
export const entranceEasing = `cubic-bezier(${motion.enter.join(', ')})`;
// Between one element and the next (bars, blocks); the stagger stops after `staggerLimit` elements, so a long list does not
// keep the last ones waiting.
export const entranceStagger = 40;
export const entranceStaggerLimit = 8;
export const entranceDelay = (index: number): number => Math.min(index, entranceStaggerLimit) * entranceStagger;

// `entered` turns true two frames after `ready` (the start state must be painted for a CSS transition to run); `settled` once
// every element has arrived (`length` ms later), so the chart drops the entrance styles and later changes (a hover, a new
// selection) keep their own quick transitions. With reduced motion both are true from the start: the chart simply appears.
// `ready`: the chart has measured its width and drawn its elements (before that there is nothing to animate).
export function useChartEntrance(ready: boolean, length: number): { entered: boolean; settled: boolean } {
  const reducedMotion = useReducedMotion();
  const [entered, setEntered] = useState(reducedMotion);
  const [settled, setSettled] = useState(reducedMotion);
  useEffect(() => {
    if (!ready || settled) return undefined;
    let frame = requestAnimationFrame(() => { frame = requestAnimationFrame(() => setEntered(true)); });
    const timer = setTimeout(() => setSettled(true), length + 100);
    return () => { cancelAnimationFrame(frame); clearTimeout(timer); };
  }, [ready, settled, length]);
  return reducedMotion ? { entered: true, settled: true } : { entered, settled };
}

// Transition of an entering element: each property with its duration, all on the entrance curve, after `delay` ms.
export function entranceTransition(parts: readonly (readonly [property: string, duration: number])[], delay = 0): ViewStyle {
  return {
    transitionProperty: parts.map(([property]) => property).join(', '),
    transitionDuration: parts.map(([, duration]) => `${duration}ms`).join(', '),
    transitionTimingFunction: parts.map(() => entranceEasing).join(', '),
    transitionDelay: `${delay}ms`,
  } as ViewStyle;
}
