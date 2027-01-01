import { useCallback, useSyncExternalStore } from 'react';
import { Dimensions } from 'react-native';
import { sizeClassOf, type SizeClass } from './tokens';

const widthSnapshot = () => Dimensions.get('window').width;
const sizeSnapshot = () => sizeClassOf(widthSnapshot());
function subscribeWindowDimensions(notify: () => void): () => void {
  const subscription = Dimensions.addEventListener('change', notify);
  return () => subscription.remove();
}

export function useSizeClass(): SizeClass {
  return useSyncExternalStore(subscribeWindowDimensions, sizeSnapshot, sizeSnapshot);
}

export function useWindowWidth(): number {
  return useSyncExternalStore(subscribeWindowDimensions, widthSnapshot, widthSnapshot);
}

function useMediaQuery(query: string): boolean {
  const subscribe = useCallback((notify: () => void) => {
    const media = globalThis.matchMedia?.(query);
    media?.addEventListener('change', notify);
    return () => media?.removeEventListener('change', notify);
  }, [query]);
  const matches = () => globalThis.matchMedia?.(query).matches ?? false;
  return useSyncExternalStore(subscribe, matches, matches);
}

// Window shorter than `height`, read from the layout viewport: a virtual keyboard that only covers the page does not change it.
export function useShortWindow(height: number): boolean {
  return useMediaQuery(`(max-height: ${height - 1}px)`);
}

// Window wide enough for Nuova spesa in two columns with its choices in sight: next to the drawer, the panel keeps over 900 dp for them.
export function useWideForm(): boolean {
  return useMediaQuery('(min-width: 1240px)');
}

// Not React Native Web's AccessibilityInfo: it files its listeners under the text of the handler, the same for every state setter, so
// removing one took away the latest added and left the others behind at every page change.
export function useReducedMotion(): boolean {
  return useMediaQuery('(prefers-reduced-motion: reduce)');
}
