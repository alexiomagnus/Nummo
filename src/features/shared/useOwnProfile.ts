import { useEffect, useMemo, useState } from 'react';
import { isGooglePhoto, maxMemberPicture, memberPictureSide, profileName, profileStamp, profileStep } from '../../domain/memberProfile';
import { prepareAvatar } from '../receipts/image';
import { useProfileImage } from '../settings/useProfileImage';
import type { Room } from './useRooms';

// The picture the groups receive: the avatar's name, the address of the Google photo (Advanced with nothing chosen, as in Settings) or a
// smaller copy of the photo. Null while that is being made.
function useMemberPicture(scope: string, googlePhoto: string | null): string | null {
  const image = useProfileImage(scope);
  const photo = image.kind === 'photo' ? image.photo : null;
  const [small, setSmall] = useState<{ photo: string; picture: string } | null>(null);
  useEffect(() => {
    if (!photo) return;
    let live = true;
    const done = (picture: string) => { if (live) setSmall({ photo, picture }); };
    // Not `fetch`: the page's policy refuses `data:` there.
    const bytes = Uint8Array.from(atob(photo.slice(photo.indexOf(',') + 1)), (c) => c.charCodeAt(0));
    prepareAvatar(new Blob([bytes], { type: photo.slice(5, photo.indexOf(';')) }), memberPictureSide, maxMemberPicture).then(done, () => done(''));
    return () => { live = false; };
  }, [photo]);
  if (photo) return small?.photo === photo ? small.picture : null;
  return image.kind === 'avatar' ? `avatar:${image.avatar}` : isGooglePhoto(googlePhoto) ? googlePhoto : '';
}

// Keeps the own profile up to date in every synced group. Rules older than the profiles refuse it: the name of the roster stays.
export function useOwnProfile(scope: string, rooms: Readonly<Record<string, Room>>, userName: string, googlePhoto: string | null) {
  const picture = useMemberPicture(scope, googlePhoto);
  const name = useMemo(() => profileName(userName), [userName]);
  useEffect(() => {
    if (picture === null) return;
    const local = { name, picture };
    // After the last key, and after the other devices' version has arrived.
    const timer = setTimeout(() => {
      for (const { db, group, profiles, transfer, cacheKey } of Object.values(rooms)) {
        if (!profiles || (transfer && transfer.phase !== 'offer')) continue;
        const key = `nummo.roomProfile.v1.${scope}.${cacheKey}`;
        const remember = () => { try { localStorage.setItem(key, profileStamp(local)); } catch { /* asked again next time */ } };
        let last: string | null;
        // Without a memory of what was sent, never overwrite.
        try { last = localStorage.getItem(key); } catch { last = null; }
        const step = profileStep(local, profiles.get(group.self_id), last);
        if (step === 'remember') remember();
        if (step === 'write') void import('../../services/rooms').then((s) => s.saveMemberProfile(db, group.id, group.self_id, local)).then(remember).catch(() => undefined);
      }
    }, 1500);
    return () => clearTimeout(timer);
  }, [scope, rooms, name, picture]);
}
