import { isCurrency, type Currency } from '../domain/currency.ts';
import { isUuid } from '../domain/contract.ts';
import { activeFirebaseConfig, backendMode, builtInFirebaseConfig, firestoreEmulator, missingFirebaseConfig, type FirebaseWebConfig } from './backendConfig.ts';
import { checkFirebaseConfig } from './customFirebase.ts';

// `code`: the common invitation of a group, checked by the Rules; the host picks the person when approving. `person`: a recovery link
// (`recover`), for an account already authorised. A link with a person only comes from the first version, never published: it still reads,
// so a saved one keeps its group, but it cannot ask for access.
export type Invitation = { config: FirebaseWebConfig; room: string; code?: string; person?: string; currency: Currency; recover: boolean };
export function destinationCode({ projectId, apiKey, appId }: FirebaseWebConfig) {
  return btoa(JSON.stringify({ projectId, apiKey, appId }));
}
// `/join`: the only address of the site the Android app opens by itself (its manifest, public/assetlinks.json). What follows `#` never
// reaches the server. The first links, without that path, still read.
const joinPath = '/join#join=';
// Short on purpose, since it is also a QR code. None of the values can contain the separator.
export function inviteLink(room: string, code: string, currency: Currency) {
  const { projectId, apiKey, appId } = activeFirebaseConfig!;
  return location.origin + joinPath + [projectId, apiKey, appId, room, code, currency, ...(backendMode === 'hybrid' ? ['hybrid'] : [])].join('~');
}
export function recoveryLink(room: string, person: string, currency: Currency, destination = destinationCode(activeFirebaseConfig!)) {
  const { projectId, apiKey, appId } = JSON.parse(atob(destination));
  return location.origin + joinPath + btoa(JSON.stringify({ projectId, apiKey, appId, room, person, currency, recover: true, hybrid: backendMode === 'hybrid' || undefined }));
}
function read(text: string) {
  if (!text.includes('~')) return JSON.parse(atob(text));
  const [projectId, apiKey, appId, room, code, currency, mode, ...rest] = text.split('~');
  if (!isUuid(code) || rest.length || (mode !== undefined && mode !== 'hybrid')) throw Error();
  return { projectId, apiKey, appId, room, code, currency, hybrid: mode === 'hybrid' || undefined };
}
export function invitation(url: string): Invitation | null {
  try {
    if (url.length > 2000) return null;
    const { projectId, apiKey, appId, room, code, person, currency, recover: flag, hybrid } = read(url.trim().split('#join=')[1]!);
    const recover = flag === true;
    if (!isCurrency(currency) || !isUuid(room) || (code === undefined && !isUuid(person)) || typeof projectId !== 'string') return null;
    const target = code === undefined ? { room, person, currency, recover } : { room, code, currency, recover: false };
    // Hybrid links must never open the real Firestore project, even in a cloud build.
    if (backendMode === 'hybrid') {
      if (hybrid !== true || missingFirebaseConfig.length || !firestoreEmulator || !builtInFirebaseConfig ||
          projectId !== builtInFirebaseConfig.projectId || appId !== builtInFirebaseConfig.appId || apiKey !== builtInFirebaseConfig.apiKey) return null;
      return { config: builtInFirebaseConfig, ...target };
    }
    if (hybrid !== undefined) return null;
    if (backendMode === 'emulator' && projectId === builtInFirebaseConfig?.projectId) return { config: builtInFirebaseConfig, ...target };
    // Never open an OAuth handler on a domain supplied by the sender.
    const parsed = checkFirebaseConfig({ projectId, apiKey, appId, authDomain: projectId + '.firebaseapp.com' }, backendMode === 'emulator' ? 'demo' : 'cloud');
    return 'config' in parsed ? { config: parsed.config, ...target } : null;
  } catch { return null; }
}

