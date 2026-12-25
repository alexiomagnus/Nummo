import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { TipId } from './tipIds';

type Tips = { show: boolean; dismissed: readonly TipId[]; setDismissed: (id: TipId, dismissed: boolean) => void };
const TipsContext = createContext<Tips>({ show: true, dismissed: [], setDismissed: () => {} });
export const useTips = (): Tips => useContext(TipsContext);

// "Mostra suggerimenti" and the tips closed with their cross, shared like the icon style: display preferences, never in the data.
export function TipsProvider({ show, dismissed, setDismissed, children }: Tips & { children: ReactNode }) {
  const value = useMemo(() => ({ show, dismissed, setDismissed }), [show, dismissed, setDismissed]);
  return <TipsContext.Provider value={value}>{children}</TipsContext.Provider>;
}
