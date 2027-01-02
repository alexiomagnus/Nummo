import { getApps, initializeApp } from 'firebase/app';
import { browserPopupRedirectResolver, browserLocalPersistence, connectAuthEmulator, getRedirectResult, GoogleAuthProvider, initializeAuth, signInWithCredential, signInWithPopup, signInWithRedirect, signOut, type User } from 'firebase/auth';
import { collection, connectFirestoreEmulator, deleteDoc, doc, initializeFirestore, runTransaction, serverTimestamp, setDoc, updateDoc, writeBatch, type Firestore } from 'firebase/firestore';
import { googleId } from './roomTransfer.ts';
import type { Invitation } from './roomInvitation.ts';
import type { MemberProfile } from '../domain/memberProfile.ts';
import { checkSharedEntry, memberName, sameSharedEntryData, parseSharedGroupData, sharedPolicy, type SharedEntryData, type SyncedSharedEntry, type SyncedSharedGroup } from '../domain/sharedExpense.ts';
import { authEmulator, backendMode, firestoreEmulator, type FirebaseWebConfig } from './backendConfig.ts';
import { onAppleHomeScreen, redirectDomain, within } from './roomSignIn.ts';
import { androidGoogleSignIn, googleSignInOnDevice, inAndroidApp } from './androidApp.ts';

function connect(config: FirebaseWebConfig, name: string) {
  const app = getApps().find(a => a.name === name) ?? initializeApp({ ...config, authDomain: redirectDomain(config.projectId) ?? config.authDomain }, name);
  const auth = initializeAuth(app, { persistence: browserLocalPersistence });
  const db = initializeFirestore(app, {});
  if (authEmulator) connectAuthEmulator(auth, `http://${authEmulator.host}:${authEmulator.port}`, { disableWarnings: true });
  if (firestoreEmulator) connectFirestoreEmulator(db, firestoreEmulator.host, firestoreEmulator.port);
  return { auth, db };
}
const connections = new Map<string, ReturnType<typeof connect>>();
// One connection per archive and hosting project. Letters, digits and underscores only: with the quotes and brackets of JSON in the name
// Google's window never hands the outcome back (28 December 2026: "popup-closed-by-user" after a complete sign-in). Still one name for
// each scope and project, since every other character is written as its code.
export const connectionName = (config: FirebaseWebConfig, scope: string) => JSON.stringify([scope, config.projectId, config.appId, config.apiKey])
  .replace(/[^A-Za-z0-9]/g, character => `_${character.charCodeAt(0).toString(16)}_`);
export function guest(config: FirebaseWebConfig, scope: string) {
  const name = connectionName(config, scope);
  if (!connections.has(name)) connections.set(name, connect(config, name));
  return connections.get(name)!;
}
const failure = (code: string) => Object.assign(new Error(code), { code });
// Longer than a sign-in with a second factor. Only where the window cannot be watched.
const windowWait = 180_000;
const requestWait = 30_000;
// `silent`: the session already there. `returned`: the page is back from Google, after the redirect started here.
export async function join(input: Invitation, scope: string, advanced: boolean, name: string, how: 'ask' | 'silent' | 'returned' = 'ask') {
  const { auth, db } = guest(input.config, scope);
  if (how === 'returned') {
    // Nothing: Google was left without choosing an account.
    if (!await within(getRedirectResult(auth, browserPopupRedirectResolver), requestWait, 'auth/network-request-failed')) throw failure('auth/popup-closed-by-user');
  } else if (how === 'silent') {
    await auth.authStateReady();
    if (!auth.currentUser || !input.recover) throw Error();
  } else {
    const native = androidGoogleSignIn(input.config.projectId, globalThis, backendMode === 'cloud');
    if (native) {
      const result = await googleSignInOnDevice(native);
      if (result.outcome !== 'ok') throw failure(result.outcome === 'cancelled' ? 'auth/popup-closed-by-user' : result.outcome === 'unavailable' ? 'auth/app-no-google-account' : 'auth/app-sign-in-failed');
      await signInWithCredential(auth, GoogleAuthProvider.credential(result.idToken));
    } else {
      if (inAndroidApp()) throw failure('auth/app-sign-in-unavailable');
      if (redirectDomain(input.config.projectId)) {
        // Back from Google with the page still in memory: nobody is waiting for the outcome any more.
        const back = new Promise<never>((_, reject) => window.addEventListener('pageshow', event => {
          if (event.persisted) reject(failure('auth/popup-closed-by-user'));
        }, { once: true }));
        await Promise.race([signInWithRedirect(auth, new GoogleAuthProvider(), browserPopupRedirectResolver), back]);
      }
      const popup = signInWithPopup(auth, new GoogleAuthProvider(), browserPopupRedirectResolver);
      await (onAppleHomeScreen() ? within(popup, windowWait, 'auth/home-screen-no-answer') : popup);
    }
  }
  const user = auth.currentUser!;
  // Asking twice is harmless, so a request without an answer can be repeated.
  await within(accessRoom(db, user, input, advanced, name), requestWait, 'unavailable');
  return user.uid;
}

// An account already in the group comes back with any link, even an expired one; a recovery link needs the authorisation left by a
// transfer; everybody else sends a request with the code of the invitation, and the host decides.
export async function accessRoom(db: Firestore, user: User, { room, person, code, recover }: Pick<Invitation, 'room' | 'person' | 'code' | 'recover'>, advanced: boolean, name: string) {
  const ref = doc(db, 'rooms', room);
  const account = { google: googleId(user), advanced, email: user.email };

  await runTransaction(db, async tx => {
    const refMember = doc(ref, 'members', user.uid);
    const member = await tx.get(refMember);
    if (member.exists()) {
      const data = member.data();
      if (person && data.person !== person) throw Error();
      if (data.google !== account.google || data.advanced !== advanced) tx.update(refMember, account);
      return;
    }
    const grant = doc(ref, 'grants', account.google);
    const allowed = await tx.get(grant);
    if (allowed.exists()) {
      const seat = allowed.data().person;
      if (person && seat !== person) throw Error();
      tx.set(refMember, { ...account, person: seat, inherited: true });
      tx.delete(grant);
      return;
    }
    if (recover || !code) throw Error();
    const request = doc(ref, 'requests', user.uid);
    // Asking again with the same link changes nothing, even after the invitation expired.
    if ((await tx.get(request)).data()?.code === code) return;
    tx.set(request, { ...account, name: memberName(name, []), code });
  });
}
export async function disconnectGuests() {
  await Promise.all([...connections.values()].map(({ auth }) => signOut(auth)));
}

export async function hostRoom(db: Firestore, id: string, self: string, name: string, currency: string, hostName: string) {
  const group = parseSharedGroupData({ name, self_id: self, people: [] }, true);
  if (!group || memberName(hostName, []) !== hostName) throw Error();
  const ref = doc(db, 'rooms', id);
  await runTransaction(db, async tx => {
    const saved = await tx.get(ref);
    // A lost answer: the same creation is already there.
    if (saved.exists()) { if (saved.data().self_id === self) return; throw Error(); }
    tx.set(ref, { ...group, closed: false, currency, hostName, ids: [self], created_at: serverTimestamp() });
  });
}

// `seen`: the name on screen, so a change made meanwhile on another device is not overwritten.
export async function renameRoom(db: Firestore, room: string, seen: string, name: string) {
  const ref = doc(db, 'rooms', room);
  await runTransaction(db, async tx => {
    const saved = (await tx.get(ref)).data()?.name;
    // A lost answer: the same change is already there.
    if (saved === name) return;
    if (saved !== seen) throw Error();
    tx.update(ref, { name });
  });
}
// Deleted for everybody and never open again. The documents stay in the project of the host.
export const closeRoom = (db: Firestore, room: string) => updateDoc(doc(db, 'rooms', room), { closed: true });

// One invitation per group: a new code replaces the old one, no document means that nobody can ask. The Rules refuse requests with
// another code or after `inviteDays`.
export const inviteDays = 7;
export const inviteRef = (db: Firestore, room: string) => doc(db, 'rooms', room, 'invites', 'current');
export const renewInvite = (db: Firestore, room: string) => setDoc(inviteRef(db, room), { code: crypto.randomUUID(), created_at: serverTimestamp() });
export const suspendInvite = (db: Firestore, room: string) => deleteDoc(inviteRef(db, room));

export async function approve(db: Firestore, room: string, uid: string) {
  const ref = doc(db, 'rooms', room);
  const request = doc(ref, 'requests', uid);
  const created = crypto.randomUUID();
  await runTransaction(db, async tx => {
    const data = (await tx.get(ref)).data();
    const group = parseSharedGroupData(data, true);
    const current = (await tx.get(request)).data();
    const member = doc(ref, 'members', uid);
    if (!data || !group || !current || (await tx.get(member)).exists()) throw Error();
    // Who was in the group before comes back as the same person, with their shares and debts.
    const seats = await Promise.all(group.people.map(p => tx.get(doc(ref, 'seats', p.id))));
    let person = seats.find(seat => seat.data()?.google === current.google)?.id;
    if (person) {
      const prior = seats.find(seat => seat.id === person)!.data()!.uid;
      if (prior !== uid && (await tx.get(doc(ref, 'members', prior))).exists()) throw Error();
    } else {
      if (group.people.length >= sharedPolicy.maxPeople) throw Error();
      person = created;
      const name = memberName(current.name, [data.hostName, ...group.people.map(p => p.name)]);
      tx.update(ref, { ids: [...data.ids, person], people: [...group.people, { id: person, name }] });
    }
    const { email, google, advanced } = current;
    tx.set(doc(ref, 'seats', person), { uid, google });
    tx.set(member, { person, email, google, advanced });
    tx.delete(request);
  });
}
// Members, or accounts authorised by a transfer that have not come in yet. The seat remembers whose it was.
export async function revoke(db: Firestore, room: string, path: 'members' | 'grants', id: string) {
  const ref = doc(db, 'rooms', room);
  const person = await runTransaction(db, async tx => {
    const target = doc(ref, path, id);
    const data = (await tx.get(target)).data();
    if (!data) return null;
    if (data.google) tx.set(doc(ref, 'seats', data.person), { uid: id, google: data.google });
    tx.delete(target);
    return data.person as string;
  });
  if (person) await removeMemberProfile(db, room, person);
}
const profileOf = (db: Firestore, room: string, person: string) => doc(db, 'rooms', room, 'profiles', person);
export const saveMemberProfile = (db: Firestore, room: string, person: string, { name, picture }: MemberProfile) => setDoc(profileOf(db, room, person), { name, picture });
// Whoever leaves takes the picture away, and the name of the roster stays. Never the reason a removal fails: older Rules refuse it.
const removeMemberProfile = (db: Firestore, room: string, person: string) => deleteDoc(profileOf(db, room, person)).catch(() => undefined);
export async function leave(db: Firestore, room: string, uid: string, person: string) {
  await removeMemberProfile(db, room, person);
  await deleteDoc(doc(db, 'rooms', room, 'members', uid));
}
export async function decline(db: Firestore, room: string, uids: readonly string[]) {
  const batch = writeBatch(db);
  uids.forEach(uid => batch.delete(doc(db, 'rooms', room, 'requests', uid)));
  await batch.commit();
}

export async function changeEntry(db: Firestore, uid: string, group: SyncedSharedGroup, id: string,
  input: SharedEntryData | null, previous?: SyncedSharedEntry, repayments: readonly SyncedSharedEntry[] = [], suggestion?: string) {
  const ref = collection(db, 'rooms', group.id, 'entries');
  await runTransaction(db, async tx => {
    const target = doc(ref, id);
    const old = (await tx.get(target)).data();
    // The same new entry sent again, after an answer that never arrived.
    if (input && !previous && old?.author === uid && sameSharedEntryData({ ...input, category_id: null, fund_id: null },
      { ...old, group_id: group.id, category_id: null, fund_id: null } as SharedEntryData)) return;
    if (old?.revision !== previous?.revision || (old && old.created_at.toDate().toISOString() !== previous?.created_at)) throw Error();
    if (!input) {
      if (!previous) throw Error();
      for (const payment of repayments) {
        if ((await tx.get(doc(ref, payment.id))).data()?.revision !== payment.revision) throw Error();
      }
      repayments.forEach(p => tx.delete(doc(ref, p.id)));
      tx.delete(target);
      return;
    }
    const { kind, amount_minor, date, description, payer_id, shares, merchant } = checkSharedEntry(input, group);
    tx.set(target, { ...(suggestion && kind === 'expense' ? { suggestion } : {}), ...(merchant ? { merchant } : {}), kind, amount_minor, date, description, payer_id, shares, participants: shares.map(s => s.person_id), author: old?.author ?? uid,
      created_at: old?.created_at ?? serverTimestamp(), updated_at: serverTimestamp(), revision: (previous?.revision ?? 0) + 1 });
  });
}
