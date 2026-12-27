import { useCallback, useEffect, useMemo, useState } from 'react';
import { defaultCurrency, type Currency } from '../../domain/currency';
import type { CurrencySnapshot, DataStore } from '../../services/dataStore';
import { message } from '../expenses/useRemoteExpenses';

// Main currency of the open archive (domain/currency.ts). `known`: what is shown is the archive's own currency and no longer a guess;
// saved expenses say it too, so a project whose setting has not arrived yet never shows them in another one.
export function useArchiveCurrency(backend: DataStore, expenses: readonly { currency: Currency }[]) {
  const [snapshot, setSnapshot] = useState<CurrencySnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => backend.watchCurrency((next) => { setSnapshot(next); setError(null); }, (reason) => setError(message(reason))), [backend]);
  const save = useCallback((currency: Currency) => backend.saveCurrency(currency), [backend]);
  const used = expenses[0]?.currency;
  return useMemo(() => ({ currency: snapshot?.saved ?? used ?? defaultCurrency, saved: snapshot?.saved ?? null, confirmed: snapshot?.confirmed ?? false, refused: snapshot?.refused ?? false,
    known: snapshot !== null || error !== null || used !== undefined, error, save }), [snapshot, used, error, save]);
}
export type ArchiveCurrencyState = ReturnType<typeof useArchiveCurrency>;
