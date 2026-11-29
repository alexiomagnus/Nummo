import { useEffect, useState, useSyncExternalStore } from 'react';
import { AccessibilityInfo, Dimensions } from 'react-native';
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

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => { if (live) setReduced(value); });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => { live = false; subscription.remove(); };
  }, []);
  return reduced;
}
