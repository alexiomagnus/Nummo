// How a person presents themselves in a synced group (pure, no SDK): the name and the picture of their profile. Each member writes only
// their own, beside the roster: IDs, shares and the name given at the entrance stay as they are.
import { normalizeCategoryName } from './category.ts';
import { memberName, sharedPolicy, type SharedPerson } from './sharedExpense.ts';

// `name` empty: the one of the roster. `picture`: empty (the initial), `avatar:<id>`, the address of a Google photo or a small JPEG.
export type MemberProfile = Readonly<{ name: string; picture: string }>;
// Mirrored by firestore.rules. 128 px are enough for the largest circle.
export const memberPictureSide = 128, maxMemberPicture = 30_000;
const googlePhoto = /^https:\/\/lh3\.googleusercontent\.com\/[A-Za-z0-9_\-=/.]{1,400}$/;
const smallPhoto = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/;

export const isGooglePhoto = (value: unknown): value is string => typeof value === 'string' && googlePhoto.test(value);
export const isMemberPicture = (value: unknown): value is string => typeof value === 'string'
  && (value === '' || /^avatar:[a-z]{1,20}$/.test(value) || googlePhoto.test(value) || (value.length <= maxMemberPicture && smallPhoto.test(value)));

export const profileName = (name: string): string => Array.from(normalizeCategoryName(name)).slice(0, sharedPolicy.maxNameLength).join('').trim();

// Written by somebody else: what is not valid counts as missing, and never hides the group.
export function parseMemberProfile(value: unknown): MemberProfile {
  const { name, picture } = (value ?? {}) as Partial<Record<keyof MemberProfile, unknown>>;
  return { name: typeof name === 'string' ? profileName(name) : '', picture: isMemberPicture(picture) ? picture : '' };
}

// The names shown, for everybody the same: in order of entrance, and who arrived later takes the number ("Maria 2").
export function currentNames(roster: readonly SharedPerson[], profiles: ReadonlyMap<string, MemberProfile>): Map<string, string> {
  const names = new Map<string, string>();
  for (const { id, name } of roster) names.set(id, memberName(profiles.get(id)?.name || name, [...names.values()]));
  return names;
}

// Short, for the browser's storage: the photo itself is not kept twice.
export const profileStamp = ({ name, picture }: MemberProfile): string => JSON.stringify([name, picture.length, picture.slice(-48)]);

// What a device does with its profile and the one in the group. It writes only a change made since it last looked (`last`): two devices
// with different profiles never answer each other, and one opened after months does not bring back an old name.
export function profileStep(local: MemberProfile, remote: MemberProfile | undefined, last: string | null): 'write' | 'remember' | 'none' {
  const stamp = profileStamp(local);
  if (!remote) return local.name || local.picture ? 'write' : 'none';
  if ((remote.name === local.name && remote.picture === local.picture) || last === null) return last === stamp ? 'none' : 'remember';
  return last === stamp ? 'none' : 'write';
}
