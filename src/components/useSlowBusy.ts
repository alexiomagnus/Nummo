import { useEffect, useState } from 'react';
import { motion } from '../theme/tokens';

// The busy look of a button, only for work that lasts: one that ends at once greyed the button for a frame or two (2 January, on request).
// It is the look alone: the caller still refuses a second press from the first moment.
export function useSlowBusy(busy: boolean): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!busy) { setSlow(false); return; }
    const timer = setTimeout(() => setSlow(true), motion.short);
    return () => clearTimeout(timer);
  }, [busy]);
  return busy && slow;
}
