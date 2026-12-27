import { useCallback, useEffect, useRef, useState } from 'react';
import { readSessionHint } from '../../services/sessionHint';
import { initialStorageMode, readStorageMode } from '../../services/storageMode';
import { latestPreferences, parsePreferences, preferencesKey, tourAlreadySeen, type Preferences } from './preferences';

function initialLanguage(): Preferences['language'] {
  // Keep the first-launch rule in public/offline.html in sync.
  const italianLocale = /^it(?:-|$)/i.test(globalThis.navigator?.language ?? '');
  return italianLocale || Intl.DateTimeFormat().resolvedOptions().timeZone === 'Europe/Rome' ? 'it' : 'en';
}

function load(): Preferences {
  let saved: string | null = null;
  try { saved = localStorage.getItem(preferencesKey); } catch { /* session-only */ }
  return { ...parsePreferences(saved, initialLanguage()), tourSeen: tourAlreadySeen(saved, initialStorageMode(readStorageMode(), readSessionHint()) !== null) };
}

// Preferences persisted in this browser only (not synced). Storage may be denied: the choice
// then still applies for the session.
// A function receives the latest preferences, for a change that depends on them.
export type PreferencesChange = Partial<Preferences> | ((current: Preferences) => Partial<Preferences>);
export function usePreferences(): [Preferences, (change: PreferencesChange) => void, () => void] {
  const [preferences, setPreferences] = useState<Preferences>(load);
  const current = useRef(preferences);
  // False after a refused write: what is saved is then older than what is in use here.
  const saved = useRef(true);
  const apply = useCallback((next: Preferences) => {
    try { localStorage.setItem(preferencesKey, JSON.stringify(next)); saved.current = true; } catch { saved.current = false; }
    current.current = next; setPreferences(next);
  }, []);
  // Another tab saved: this one shows the same choices.
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key !== preferencesKey || event.newValue === null) return;
      current.current = latestPreferences(event.newValue, current.current); saved.current = true;
      setPreferences(current.current);
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  // Only the fields of the change replace the saved ones: a whole copy kept in memory would undo the choices of another tab.
  const update = useCallback((change: PreferencesChange) => {
    let raw: string | null = null;
    if (saved.current) try { raw = localStorage.getItem(preferencesKey); } catch { /* session-only */ }
    const base = latestPreferences(raw, current.current);
    apply({ ...base, ...(typeof change === 'function' ? change(base) : change) });
  }, [apply]);
  // The tour already seen is a fact, not a choice: "Ripristina predefiniti" does not bring it back.
  const reset = useCallback(() => apply({ ...parsePreferences(null, initialLanguage()), tourSeen: current.current.tourSeen }), [apply]);
  return [preferences, update, reset];
}
