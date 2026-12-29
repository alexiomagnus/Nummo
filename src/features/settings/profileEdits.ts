import type { StoredProfile } from '../../services/profile';

// A change of the profile made by the user, apart from one received from another device: only the first is sent (`useProfileSync`).
// In Standard nobody listens. `scope`: the archive, `local` or the UID.
type Edit = Partial<StoredProfile> & { scope: string };
const listeners = new Set<(edit: Edit) => void>();
export const announceProfile = (edit: Edit) => { for (const listener of listeners) listener(edit); };
export function onProfileEdit(listener: (edit: Edit) => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
