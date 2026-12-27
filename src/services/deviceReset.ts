// "Ripristina Nummo" (27 December, on request): what the browser keeps besides the archive.
// Everything of Nummo's goes, a key added later included, except group links, reset markers, the connected project and the values of the other archives of this
// browser. `scope`: the archive emptied, `local` or the UID; in Advanced the mode and the session stay too, so the same project opens again.
type Storage = Pick<globalThis.Storage, 'length' | 'key' | 'removeItem'>;
export const localRoomResetKey = 'nummo.roomReset.v1.local';
const firebaseKeys = ['nummo.firebaseConfig.v1'];
const sessionKeys = ['nummo.storageMode.v1', 'nummo.session.hint.v1'];
// One value per archive: `<key>.local` in Standard (the picture has no suffix there), `<key>.<uid>` in Advanced.
const archiveKeys = ['nummo.expenseDraft.v1', 'nummo.notifications.v1', 'nummo.preferredCategories.v1', 'nummo.defaultFund.v1',
  'nummo.defaultCategories.v1', 'nummo.profile.v1', 'nummo.profileOffer.v1'];

export const isResetKey = (key: string, scope = 'local'): boolean => key.startsWith('nummo.') && !firebaseKeys.includes(key)
  && !key.startsWith('nummo.rooms.v1.') && !key.startsWith('nummo.roomReset.v1.')
  && (scope === 'local' || (!sessionKeys.includes(key) && !archiveKeys.includes(key)))
  && !archiveKeys.some((base) => key.startsWith(`${base}.`) && key !== `${base}.${scope}`);

export function clearDeviceKeys(scope = 'local', storage: Storage = localStorage): void {
  const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index)).filter((key): key is string => key !== null && isResetKey(key, scope));
  for (const key of keys) storage.removeItem(key);
}
