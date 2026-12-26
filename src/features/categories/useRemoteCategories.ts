import { useCallback, useEffect, useMemo, useState } from 'react';
import { localizeDefaultCategories, normalizeCategoryName, sortCategories, type Category, type CategoryIcon } from '../../domain/category';
import { parseSyncedCategory, type SyncedCategory } from '../../domain/firestore';
import type { DataStore } from '../../services/dataStore';
import { useI18n } from '../../i18n/I18nProvider';
import { message } from '../expenses/useRemoteExpenses';
import { actionCleared, actionFailed, listenerFailed, noDataErrors, snapshotReceived, visibleError } from '../workspace/dataErrors';
export function useRemoteCategories(backend: DataStore) {
  const { t } = useI18n();
  // As the archive has them; `categories` below names the defaults in the current language, for everything that is shown.
  const [saved, setSaved] = useState<SyncedCategory[]>([]);
  const categories = useMemo(() => sortCategories(localizeDefaultCategories(saved, t)), [saved, t]);
  const [ready, setReady] = useState(false);
  // The listener's failure stays until it delivers again; a later successful operation must not hide it (dataErrors.ts).
  const [errors, setErrors] = useState(noDataErrors);
  const [sync, setSync] = useState({ fromCache: true, pending: false });
  useEffect(() => backend.watchCategories((s) => {
    setSaved(s.records); setReady(true); setErrors((old) => snapshotReceived(old, 'categories'));
    setSync({ fromCache: s.fromCache, pending: s.pending });
  }, (e) => { setSaved([]); setReady(false); setErrors((old) => listenerFailed(old, 'categories', message(e))); }), [backend]);
  const mutate = async (action: () => Promise<void>) => {
    try { await action(); setErrors(actionCleared); return true; }
    catch (e) { setErrors((old) => actionFailed(old, message(e))); return false; }
  };
  // Stable (only state setters and the backend): the memoised new-expense form receives it as a prop.
  // Resolves with the new ID once the server confirmed it, so the caller can select it; null on failure.
  const createCategory = useCallback(async (name: string, icon: CategoryIcon | null): Promise<string | null> => {
    const id = crypto.randomUUID();
    try { await backend.saveCategory(id, name, icon); setErrors(actionCleared); return id; }
    catch (e) { setErrors((old) => actionFailed(old, message(e))); return null; }
  }, [backend]);
  const find = (id: string) => {
    const record = saved.find((c) => c.id === id);
    if (!record) throw new Error('Categoria non trovata.');
    return record;
  };
  return {
    categories, saved, ready, error: visibleError(errors), sync,
    createCategory,
    deleteCategory: (id: string) => mutate(() => backend.removeCategory(find(id))),
    updateCategory: (id: string, name: string, icon: CategoryIcon | null, expected: Category) => mutate(() => {
      const shown = categories.find((c) => c.id === id);
      const stored = find(id);
      // `expected` is the category as the editor opened it: its revision counts (the store refuses a stale one), the name is the archive's.
      const c = parseSyncedCategory({ ...stored, revision: (expected as SyncedCategory).revision });
      if (!c || expected.id !== id) throw new Error('Categoria non valida.');
      // Only the icon changed: the saved name stays, not its translation.
      return backend.saveCategory(id, normalizeCategoryName(name) === shown?.label ? stored.label : name, icon, c);
    }),
  };
}
