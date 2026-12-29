import { useEffect, useRef } from 'react';
import { clipToLength } from '../../domain/policy';
import { getDatabase } from '../../services/firebase';
import { saveProfile, seedProfile, watchProfile, type StoredProfile } from '../../services/profile';
import { maxUserNameLength } from './preferences';
import { onProfileEdit } from './profileEdits';
import { parseProfileImage, serializeProfileImage } from './profileImage';
import { readProfileImage, saveProfileImage } from './useProfileImage';

// Advanced mode: the profile follows the account. What the server has replaces what is here; only a change made by the user goes out
// (`announceProfile`), a moment after the last key. `uid` null: nobody signed in.
export function useProfileSync(uid: string | null, name: string, onName: (name: string) => void) {
  const latest = useRef({ name, onName });
  latest.current = { name, onName };
  useEffect(() => {
    if (uid === null) return;
    const db = getDatabase();
    let pending: Partial<StoredProfile> = {};
    let timer: ReturnType<typeof setTimeout> | undefined;
    let seeded = false;
    const image = () => serializeProfileImage(readProfileImage(uid)) ?? '';
    const send = () => {
      clearTimeout(timer);
      if (Object.keys(pending).length === 0) return;
      const patch = pending;
      pending = {};
      // Refused (older Rules): the choice stays on this device.
      void saveProfile(db, uid, patch).catch(() => undefined);
    };
    const stopEdits = onProfileEdit(({ scope, ...patch }) => {
      if (scope !== uid) return;
      pending = { ...pending, ...patch };
      clearTimeout(timer);
      timer = setTimeout(send, 600);
    });
    const stop = watchProfile(db, uid, (saved) => {
      if (saved.name !== undefined && pending.name === undefined && saved.name !== latest.current.name) latest.current.onName(clipToLength(saved.name, maxUserNameLength));
      if (saved.image !== undefined && pending.image === undefined && saved.image !== image()) saveProfileImage(parseProfileImage(saved.image), uid, false);
      if (seeded) return;
      seeded = true;
      const local = { name: latest.current.name, image: image() };
      if ((saved.name === undefined && local.name) || (saved.image === undefined && local.image)) void seedProfile(db, uid, local).catch(() => undefined);
    });
    window.addEventListener('pagehide', send);
    return () => { window.removeEventListener('pagehide', send); stopEdits(); stop(); send(); };
  }, [uid]);
}
