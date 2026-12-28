import { disconnectGuests } from './rooms';
import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence, browserPopupRedirectResolver, connectAuthEmulator, GoogleAuthProvider, initializeAuth,
  onAuthStateChanged, signInWithCredential, signInWithPopup, signOut, type Auth, type User,
} from 'firebase/auth';
import {
  clearIndexedDbPersistence, connectFirestoreEmulator, initializeFirestore, memoryLocalCache, persistentLocalCache,
  persistentMultipleTabManager, terminate, waitForPendingWrites, type Firestore,
} from 'firebase/firestore';
import { androidGoogleSignIn, googleSignInOnDevice, inAndroidApp, type AndroidOutcome } from './androidApp';
import { activeFirebaseConfig, authEmulator, backendMode, customFirebaseConfig, firestoreEmulator, persistentCache } from './backendConfig';
import { writeCacheCleanupNotice } from './cacheCleanupNotice';
import { readSessionHint } from './sessionHint';
import { profilePhotoURL } from './sessionProfile';

// Android uses its native Google credential. A connected cloud project must authorize the app's OAuth client.
const appSignIn = () => androidGoogleSignIn(activeFirebaseConfig?.projectId ?? '', globalThis, backendMode === 'cloud' && customFirebaseConfig !== null);

let services: { auth: Auth; db: Firestore; persistent: boolean } | undefined;
function getServices() {
  if (services) return services;
  if (!activeFirebaseConfig) throw new Error('No Firebase project connected');
  const app = initializeApp(activeFirebaseConfig);
  // On mobile browsers a popup resolver given here is initialised eagerly (Google's gapi script and an iframe) and the
  // saved session is restored only afterwards. Restoring needs none of it, so when the last visit ended signed in the
  // resolver is only supplied at sign-in (below), where the SDK initialises it on demand.
  // The app never uses the popup: no resolver (and none of its Google scripts and frames) there.
  const auth = initializeAuth(app, readSessionHint() === null && !inAndroidApp()
    ? { persistence: browserLocalPersistence, popupRedirectResolver: browserPopupRedirectResolver }
    : { persistence: browserLocalPersistence });
  const persistent = persistentCache && typeof indexedDB !== 'undefined';
  const db = initializeFirestore(app, {
    localCache: persistent ? persistentLocalCache({ tabManager: persistentMultipleTabManager() }) : memoryLocalCache(),
  });
  if (authEmulator) connectAuthEmulator(auth, `http://${authEmulator.host}:${authEmulator.port}`, { disableWarnings: true });
  if (firestoreEmulator) connectFirestoreEmulator(db, firestoreEmulator.host, firestoreEmulator.port);
  services = { auth, db, persistent };
  return services;
}
export const currentOwner = () => getServices().auth.currentUser!;
export const getDatabase = (): Firestore => getServices().db;
// Starts the SDK at import time: restoring the saved session waits for a network round trip, which then overlaps
// the first render instead of starting after it. Initialisation errors are reported by useSession, as before.
export function warmUpServices(): void {
  try { getServices(); } catch { /* reported when the session is watched */ }
}
export type SessionUser = Readonly<{ uid: string; name: string | null; email: string | null; photoURL: string | null }>;
const toSessionUser = (user: User | null): SessionUser | null => user && {
  uid: user.uid, name: user.displayName?.trim() || null, email: user.email,
  photoURL: profilePhotoURL(user),
};
export function watchSession(listener: (user: SessionUser | null) => void): () => void {
  return onAuthStateChanged(getServices().auth, (user) => listener(toSessionUser(user)));
}
// Outcomes of the app's sign-in as `auth/...` codes for `signInError`: a dismissed sheet is silent, like a closed popup.
const appSignInCodes: Record<Exclude<AndroidOutcome, 'ok'>, string> = {
  cancelled: 'auth/popup-closed-by-user', unavailable: 'auth/app-no-google-account', error: 'auth/app-sign-in-failed',
};

export async function signInWithGoogle(): Promise<void> {
  const app = appSignIn();
  if (app) {
    const result = await googleSignInOnDevice(app);
    if (result.outcome !== 'ok') throw Object.assign(new Error('Accesso dall\'app non riuscito.'), { code: appSignInCodes[result.outcome] });
    try { await signInWithCredential(getServices().auth, GoogleAuthProvider.credential(result.idToken)); }
    catch (reason) {
      if (backendMode === 'cloud' && customFirebaseConfig && (reason as { code?: string } | null)?.code === 'auth/invalid-credential') {
        throw Object.assign(new Error('Google OAuth client not accepted by connected project'), { code: 'auth/app-client-not-authorized' });
      }
      throw reason;
    }
    return;
  }
  if (inAndroidApp()) throw Object.assign(new Error('Android Google sign-in unavailable'), { code: 'auth/app-sign-in-unavailable' });
  await signInWithPopup(getServices().auth, new GoogleAuthProvider(), browserPopupRedirectResolver);
}
// Signs out after the pending writes. With the on-disk cache (EXPO_PUBLIC_FIRESTORE_CACHE=persistent) it then stops
// Firestore and deletes that cache, so the account's data does not stay in the browser after "Esci". A stopped
// Firestore cannot start again in this page: `true` = the caller must reload it. Another tab can keep the cache
// open and leave deletion pending. In that case logout proceeds and the next page warns about the cache.
export async function signOutUser(): Promise<boolean> {
  // Do not strand acknowledged-in-the-UI operations under a different account.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const { auth, db, persistent } = getServices();
  try {
    await Promise.race([
      waitForPendingWrites(db),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Scritture in attesa: riconnettiti prima di uscire.')), 5000); }),
    ]);
    await disconnectGuests();
    await signOut(auth);
    // The app: forget the chosen account too, so the next sign-in offers the choice again.
    try { appSignIn()?.googleSignOut(); } catch { /* app gone */ }
  } finally { clearTimeout(timer); }
  if (!persistent) return false;
  try {
    const cleanCache = terminate(db).then(() => clearIndexedDbPersistence(db)).then(() => true);
    const cleared = await Promise.race([
      cleanCache,
      new Promise<false>((resolve) => { timer = setTimeout(() => resolve(false), 5000); }),
    ]);
    writeCacheCleanupNotice(!cleared);
  } catch {
    // Sign-out already succeeded. Report the unconfirmed cleanup after reload.
    writeCacheCleanupNotice(true);
  } finally { clearTimeout(timer); }
  return true;
}
