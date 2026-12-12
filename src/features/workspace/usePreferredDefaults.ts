import { useCallback, useEffect, useMemo, useState } from 'react';
import { legacyDefaultId, preferredDefaultsError, type PreferredDefaults } from '../../domain/preferredDefaults';
import { errorCode } from '../../services/errorCode';
import type { DataStore } from '../../services/dataStore';
import { readPreferredCategories } from '../categories/preferredCategories';
import { readDefaultFund } from '../funds/defaultFund';

function preferenceError(reason: unknown): string {
  return errorCode(reason) === 'permission-denied'
    ? 'Accesso alle preferenze negato. Verifica le regole Firestore del progetto collegato.'
    : preferredDefaultsError;
}

export function usePreferredDefaults(backend: DataStore, uid: string) {
  const legacy = useMemo(() => {
    const categories = readPreferredCategories(uid);
    const fund = legacyDefaultId(readDefaultFund(uid));
    return { expense: legacyDefaultId(categories.expense), list: legacyDefaultId(categories.list), fund, listFund: fund };
  }, [uid]);
  const [saved, setSaved] = useState<PreferredDefaults | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let attemptedMigration = false;
    const failed = (reason: unknown) => { if (active) setError(preferenceError(reason)); };
    const stop = backend.watchPreferredDefaults((value) => {
      if (!active) return;
      setSaved(value);
      setError(null);
      if (!value && !attemptedMigration && Object.values(legacy).some(Boolean)) {
        attemptedMigration = true;
        // The adapter imports legacy choices only if an archive preference document still does not exist.
        void backend.savePreferredDefaults({}, legacy).catch(failed);
      }
    }, failed);
    return () => { active = false; stop(); };
  }, [backend, legacy]);

  const change = useCallback((patch: Partial<PreferredDefaults>) => {
    setError(null);
    void backend.savePreferredDefaults(patch, legacy).catch((reason) => setError(preferenceError(reason)));
  }, [backend, legacy]);

  return { preferred: saved ?? legacy, error, change };
}
