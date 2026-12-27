// "Ripristina Nummo su questo dispositivo" (Standard only, 27 December, on request): what the browser keeps besides the archive.
// Everything of Nummo's goes, a key added later included, except what belongs to Firebase, which a reset never touches:
// the connected project and the values kept per account (their key ends with the UID).
type Storage = Pick<globalThis.Storage, 'length' | 'key' | 'removeItem'>;
const firebaseKeys = ['nummo.firebaseConfig.v1'];
// One value per archive: `<key>.local` in Standard (the picture has no suffix there), `<key>.<uid>` in Advanced.
const archiveKeys = ['nummo.expenseDraft.v1', 'nummo.notifications.v1', 'nummo.preferredCategories.v1', 'nummo.defaultFund.v1',
  'nummo.defaultCategories.v1', 'nummo.profile.v1'];

export const isResetKey = (key: string): boolean => key.startsWith('nummo.') && !firebaseKeys.includes(key)
  && !archiveKeys.some((base) => key.startsWith(`${base}.`) && key !== `${base}.local`);

export function clearDeviceKeys(storage: Storage = localStorage): void {
  const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index)).filter((key): key is string => key !== null && isResetKey(key));
  for (const key of keys) storage.removeItem(key);
}
