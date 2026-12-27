import { useSyncExternalStore } from 'react';
import { observeTextSize, textScale } from './textSize';

// How much the system enlarges the text (Android's font size), for what computes a font size from the room it has. React reads it again
// right after subscribing, when it is first measured.
export const useTextScale = (): number => useSyncExternalStore(observeTextSize, textScale, () => 1);
