import { isCurrency, type Currency } from '../domain/currency.ts';
import { isUuid } from '../domain/contract.ts';
import { activeFirebaseConfig, backendMode, builtInFirebaseConfig, type FirebaseWebConfig } from './backendConfig.ts';
import { checkFirebaseConfig } from './customFirebase.ts';

export type Invitation = { config: FirebaseWebConfig; room: string; person: string; currency: Currency };
export function invite(room: string, person: string, currency: Currency) {
  const { projectId, apiKey, appId } = activeFirebaseConfig!;
  return location.origin + '/#join=' + btoa(JSON.stringify({ projectId, apiKey, appId, room, person, currency }));
}
export function invitation(url: string): Invitation | null {
  try {
    if (url.length > 2000 || backendMode === 'hybrid') return null;
    const { projectId, apiKey, appId, room, person, currency } = JSON.parse(atob(url.trim().split('#join=')[1]!));
    if (!isCurrency(currency) || !isUuid(room) || !isUuid(person) || typeof projectId !== 'string') return null;
    if (backendMode === 'emulator' && projectId === builtInFirebaseConfig?.projectId) return { config: builtInFirebaseConfig, room, person, currency };
    // Never open an OAuth handler on a domain supplied by the sender.
    const parsed = checkFirebaseConfig({ projectId, apiKey, appId, authDomain: projectId + '.firebaseapp.com' }, backendMode === 'emulator' ? 'demo' : 'cloud');
    return 'config' in parsed ? { config: parsed.config, room, person, currency } : null;
  } catch { return null; }
}

