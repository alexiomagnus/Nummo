// Settings and consent stay in the browser. Existing remembered keys keep their destination and
// storage key. A new key starts in memory and only persists after an explicit choice.
import { useSyncExternalStore } from 'react';
import { aiDestination, aiScanConsent, aiKeysStorageKey, aiSettingsKey, defaultAiSettings, parseAiKeys, parseAiSettings, withAiKey, type AiKeys, type AiSettings } from '../../domain/receiptAi';

type State = Readonly<{ settings: AiSettings; keys: AiKeys; remembered: AiKeys; keyStorageError: boolean }>;

function load(): State {
  try {
    const remembered = parseAiKeys(localStorage.getItem(aiKeysStorageKey));
    return { settings: parseAiSettings(localStorage.getItem(aiSettingsKey)), keys: remembered, remembered, keyStorageError: false };
  } catch {
    return { settings: defaultAiSettings, keys: {}, remembered: {}, keyStorageError: false };
  }
}

let state: State = load();
const listeners = new Set<() => void>();
const set = (next: State) => { state = next; listeners.forEach((listener) => listener()); };
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

// False after a refused write: what is saved is then older than what is in use here.
let settingsSaved = true;
// Starts from what was saved last: another tab may have changed the service or withdrawn a consent since this one was opened.
function changeSettings(change: Partial<AiSettings>) {
  let base = state.settings;
  try {
    const raw = settingsSaved ? localStorage.getItem(aiSettingsKey) : null;
    if (raw !== null) base = parseAiSettings(raw);
  } catch { /* storage denied */ }
  const settings = { ...base, ...change };
  try { localStorage.setItem(aiSettingsKey, JSON.stringify(settings)); settingsSaved = true; } catch { settingsSaved = false; }
  set({ ...state, settings });
}

// A choice made in another tab applies here too, a withdrawn consent above all.
globalThis.window?.addEventListener?.('storage', (event) => {
  if (event.key !== aiSettingsKey) return;
  settingsSaved = true;
  set({ ...state, settings: parseAiSettings(event.newValue) });
});

function updateRemembered(destination: string, value: string, onlyIfRemembered = false): AiKeys | null {
  try {
    // Read the latest saved keys so changing one provider preserves another tab's changes to the others.
    const saved = parseAiKeys(localStorage.getItem(aiKeysStorageKey));
    if (onlyIfRemembered && !saved[destination]) return saved;
    const next = withAiKey(saved, destination, value);
    if (Object.keys(next).length) localStorage.setItem(aiKeysStorageKey, JSON.stringify(next));
    else localStorage.removeItem(aiKeysStorageKey);
    return next;
  } catch { return null; }
}

function setApiKey(value: string) {
  const destination = aiDestination(state.settings);
  if (!destination) return;
  const keys = { ...state.keys, [destination]: value };
  if (!state.remembered[destination]) { set({ ...state, keys, keyStorageError: false }); return; }
  const remembered = updateRemembered(destination, value, true);
  set({ ...state, keys, remembered: remembered ?? state.remembered, keyStorageError: remembered === null });
}

function rememberApiKey(remember: boolean) {
  const destination = aiDestination(state.settings);
  const key = state.keys[destination] ?? '';
  if (!destination || (remember && !withAiKey({}, destination, key)[destination])) return;
  const remembered = updateRemembered(destination, remember ? key : '');
  set({ ...state, remembered: remembered ?? state.remembered, keyStorageError: remembered === null });
}

function forgetApiKey() {
  const destination = aiDestination(state.settings);
  if (!destination) return;
  const remembered = updateRemembered(destination, '');
  const keys = { ...state.keys, [destination]: '' };
  set({ ...state, keys, remembered: remembered ?? state.remembered, keyStorageError: remembered === null });
  changeSettings({ consent: '', textConsent: '', pdfConsent: '' });
}

export function clearSessionAiKeys() {
  let remembered = state.remembered;
  try { remembered = parseAiKeys(localStorage.getItem(aiKeysStorageKey)); } catch { /* storage denied */ }
  set({ ...state, keys: remembered, remembered, keyStorageError: false });
}

export function useReceiptAi() {
  const current = useSyncExternalStore(subscribe, () => state);
  const destination = aiDestination(current.settings);
  return {
    settings: current.settings, destination,
    // A key belongs to one service: another provider or address shows (and uses) its own.
    apiKey: current.keys[destination] ?? '',
    remembered: Boolean(current.remembered[destination]),
    keyStorageError: current.keyStorageError,
    rememberApiKey,
    forgetApiKey,
    // Consent is given for one destination: another provider or address asks again.
    consented: destination !== '' && current.settings.consent === aiScanConsent(current.settings),
    change: changeSettings,
    setApiKey,
    giveConsent: () => changeSettings({ consent: aiScanConsent(state.settings) }),
  };
}
