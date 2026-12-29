// The owner's profile in their own Firebase (29 December 2026): the name and the picture of Settings → Profilo, the same on every device
// signed in. One document; each field is written by itself, so a device never undoes the other one's change.
import { doc, onSnapshot, runTransaction, setDoc, type Firestore } from 'firebase/firestore';

// `image`: as in the browser (`serializeProfileImage`), empty for none. A missing field was never saved.
export type StoredProfile = { name: string; image: string };
export const emptyProfile: StoredProfile = { name: '', image: '' };
export const profileRef = (db: Firestore, uid: string) => doc(db, 'users', uid, 'settings', 'profile');

const read = (data: Record<string, unknown> | undefined): Partial<StoredProfile> => ({
  ...(typeof data?.name === 'string' ? { name: data.name } : {}), ...(typeof data?.image === 'string' ? { image: data.image } : {}),
});

// Only what the server confirmed. Rules older than this document refuse it: the profile then stays on the device, as before.
export function watchProfile(db: Firestore, uid: string, next: (value: Partial<StoredProfile>) => void) {
  return onSnapshot(profileRef(db, uid), { includeMetadataChanges: true }, (snapshot) => {
    if (!snapshot.metadata.fromCache && !snapshot.metadata.hasPendingWrites) next(read(snapshot.data()));
  }, () => undefined);
}
export const saveProfile = (db: Firestore, uid: string, patch: Partial<StoredProfile>) => setDoc(profileRef(db, uid), patch, { merge: true });

// The profile a device already had, for the fields nobody saved yet.
export async function seedProfile(db: Firestore, uid: string, local: StoredProfile) {
  await runTransaction(db, async (tx) => {
    const saved = read((await tx.get(profileRef(db, uid))).data());
    const missing = Object.fromEntries(Object.entries(local).filter(([key, value]) => value !== '' && !(key in saved)));
    if (Object.keys(missing).length) tx.set(profileRef(db, uid), missing, { merge: true });
  });
}
