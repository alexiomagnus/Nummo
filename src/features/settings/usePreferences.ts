import { useCallback, useState } from 'react';
import { readSessionHint } from '../../services/sessionHint';
import { initialStorageMode, readStorageMode } from '../../services/storageMode';
import { parsePreferences, preferencesKey, tourAlreadySeen, type Preferences } from './preferences';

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
  const save = (next: Preferences) => { try { localStorage.setItem(preferencesKey, JSON.stringify(next)); } catch { /* session-only */ } };
  const update = useCallback((change: PreferencesChange) => {
    setPreferences((current) => { const next = { ...current, ...(typeof change === 'function' ? change(current) : change) }; save(next); return next; });
  }, []);
  // The tour already seen is a fact, not a choice: "Ripristina predefiniti" does not bring it back.
  const reset = useCallback(() => {
    setPreferences((current) => { const next = { ...parsePreferences(null, initialLanguage()), tourSeen: current.tourSeen }; save(next); return next; });
  }, []);
  return [preferences, update, reset];
}
