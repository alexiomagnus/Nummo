import { isCurrency, type Currency } from '../domain/currency.ts';
import { isUuid } from '../domain/contract.ts';
import { activeFirebaseConfig, backendMode, builtInFirebaseConfig, firestoreEmulator, missingFirebaseConfig, type FirebaseWebConfig } from './backendConfig.ts';
import { checkFirebaseConfig } from './customFirebase.ts';

export type Invitation = { config: FirebaseWebConfig; room: string; person: string; currency: Currency; recover: boolean };
export function destinationCode({ projectId, apiKey, appId }: FirebaseWebConfig) {
  return btoa(JSON.stringify({ projectId, apiKey, appId }));
}
export function invite(room: string, person: string, currency: Currency, destination = destinationCode(activeFirebaseConfig!), recover = false) {
  const { projectId, apiKey, appId } = JSON.parse(atob(destination));
  return location.origin + '/#join=' + btoa(JSON.stringify({ projectId, apiKey, appId, room, person, currency, recover, hybrid: backendMode === 'hybrid' || undefined }));
}
export function invitation(url: string): Invitation | null {
  try {
    if (url.length > 2000) return null;
    const { projectId, apiKey, appId, room, person, currency, recover: flag, hybrid } = JSON.parse(atob(url.trim().split('#join=')[1]!));
    const recover = flag === true;
    if (!isCurrency(currency) || !isUuid(room) || !isUuid(person) || typeof projectId !== 'string') return null;
    // Hybrid links must never open the real Firestore project, even in a cloud build.
    if (backendMode === 'hybrid') {
      if (hybrid !== true || missingFirebaseConfig.length || !firestoreEmulator || !builtInFirebaseConfig ||
          projectId !== builtInFirebaseConfig.projectId || appId !== builtInFirebaseConfig.appId || apiKey !== builtInFirebaseConfig.apiKey) return null;
      return { config: builtInFirebaseConfig, room, person, currency, recover };
    }
    if (hybrid !== undefined) return null;
    if (backendMode === 'emulator' && projectId === builtInFirebaseConfig?.projectId) return { config: builtInFirebaseConfig, room, person, currency, recover };
    // Never open an OAuth handler on a domain supplied by the sender.
    const parsed = checkFirebaseConfig({ projectId, apiKey, appId, authDomain: projectId + '.firebaseapp.com' }, backendMode === 'emulator' ? 'demo' : 'cloud');
    return 'config' in parsed ? { config: parsed.config, room, person, currency, recover } : null;
  } catch { return null; }
}

