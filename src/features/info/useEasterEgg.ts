import { useCallback, useEffect, useRef, useState } from 'react';
import type { GestureResponderEvent } from 'react-native';
import { useHaptics } from '../../components/Haptics';
import { useReducedMotion } from '../../theme/useSizeClass';

// The easter egg of the Info page (24 December, on request): the Nummo card held for two seconds (27 December; three before) opens the
// choice of EasterEggs. The first time in this browser it also says "Easter egg sbloccato!".
export const holdDuration = 2000;
// The card opens on the easter eggs; the first time it waits, for its words to be read.
export const openDuration = 700;
export const unlockedPause = 1400;
const moveSlop = 12;
const unlockedKey = 'nummo.easterEgg.v1';

// Storage unavailable: it simply reads as the first time.
const isUnlocked = () => { try { return localStorage.getItem(unlockedKey) !== null; } catch { return false; } };
const remember = () => { try { localStorage.setItem(unlockedKey, '1'); } catch { /* see above */ } };

// The finger may still be down when the choice opens under it: lifting it must not choose the easter egg it is on.
function ignoreRelease() {
  const swallow = (event: Event) => { event.preventDefault(); event.stopPropagation(); };
  const end = () => {
    window.removeEventListener('click', swallow, true);
    window.removeEventListener('pointerdown', end, true);
    window.removeEventListener('pointerup', later, true);
    window.removeEventListener('pointercancel', later, true);
  };
  // The click comes right after the release.
  const later = () => { setTimeout(end, 80); };
  window.addEventListener('click', swallow, true);
  window.addEventListener('pointerdown', end, true);
  window.addEventListener('pointerup', later, true);
  window.addEventListener('pointercancel', later, true);
}

export type EggPhase = 'idle' | 'holding' | 'burst' | 'unlocked';
export function useEasterEgg(onOpen: () => void) {
  const haptic = useHaptics();
  const reduced = useReducedMotion();
  const [phase, setPhase] = useState<EggPhase>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const origin = useRef<{ x: number; y: number } | null>(null);
  // Where the press started, for the animation.
  const point = useRef({ x: 0, y: 0 });
  const latest = useRef(onOpen);
  latest.current = onOpen;
  useEffect(() => () => clearTimeout(timer.current), []);
  const cancel = useCallback(() => {
    if (!origin.current) return;
    origin.current = null;
    clearTimeout(timer.current);
    setPhase('idle');
  }, []);
  const finish = () => {
    origin.current = null;
    haptic();
    ignoreRelease();
    const first = !isUnlocked();
    remember();
    setPhase(first ? 'unlocked' : 'burst');
    timer.current = setTimeout(() => latest.current(), first ? unlockedPause + (reduced ? 0 : openDuration) : reduced ? 0 : openDuration);
  };
  type Pointer = { clientX: number; clientY: number; button: number; isPrimary: boolean };
  const pointer = (event: unknown) => (event as { nativeEvent: Pointer }).nativeEvent;
  const handlers = {
    onPointerDown: (event: GestureResponderEvent) => {
      const { clientX, clientY, button, isPrimary } = pointer(event);
      if (phase !== 'idle' || button !== 0 || !isPrimary) return;
      origin.current = point.current = { x: clientX, y: clientY };
      setPhase('holding');
      timer.current = setTimeout(finish, holdDuration);
    },
    onPointerMove: (event: GestureResponderEvent) => {
      const { clientX, clientY } = pointer(event);
      if (origin.current && Math.hypot(clientX - origin.current.x, clientY - origin.current.y) > moveSlop) cancel();
    },
    onPointerUp: cancel, onPointerCancel: cancel, onPointerLeave: cancel,
    // The browser's own long press (selection, menu) must not interrupt the hold.
    onContextMenu: (event: { preventDefault: () => void }) => event.preventDefault(),
  } as object;
  return { phase, handlers, point };
}
