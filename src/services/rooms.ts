import { getApps, initializeApp } from 'firebase/app';
import { browserPopupRedirectResolver, browserSessionPersistence, connectAuthEmulator, GoogleAuthProvider, initializeAuth, signInWithCredential, signInWithPopup, signOut } from 'firebase/auth';
import { collection, connectFirestoreEmulator, doc, initializeFirestore, runTransaction, serverTimestamp, type Firestore } from 'firebase/firestore';
import type { Invitation } from './roomInvitation.ts';
import { checkSharedEntry, checkSharedGroup, type SharedGroupData, type SharedEntryData, type SyncedSharedEntry, type SyncedSharedGroup } from '../domain/sharedExpense.ts';
import { authEmulator, backendMode, firestoreEmulator, type FirebaseWebConfig } from './backendConfig.ts';
import { androidGoogleSignIn, googleSignInOnDevice, inAndroidApp } from './androidApp.ts';

function connect(config: FirebaseWebConfig, name: string) {
  const app = getApps().find(a => a.name === name) ?? initializeApp(config, name);
  const auth = initializeAuth(app, { persistence: browserSessionPersistence });
  const db = initializeFirestore(app, {});
  if (authEmulator) connectAuthEmulator(auth, `http://${authEmulator.host}:${authEmulator.port}`, { disableWarnings: true });
  if (firestoreEmulator) connectFirestoreEmulator(db, firestoreEmulator.host, firestoreEmulator.port);
  return { auth, db };
}
const connections = new Map<string, ReturnType<typeof connect>>();
export function guest(config: FirebaseWebConfig, scope: string) {
  const name = JSON.stringify([scope, config.projectId, config.appId, config.apiKey]);
  if (!connections.has(name)) connections.set(name, connect(config, name));
  return connections.get(name)!;
}
export async function join(input: Invitation, scope: string) {
  const { auth, db } = guest(input.config, scope);
  const native = androidGoogleSignIn(input.config.projectId, globalThis, backendMode === 'cloud');
  if (native) {
    const result = await googleSignInOnDevice(native);
    if (result.outcome !== 'ok') throw Error();
    await signInWithCredential(auth, GoogleAuthProvider.credential(result.idToken));
  } else {
    if (inAndroidApp()) throw Error();
    await signInWithPopup(auth, new GoogleAuthProvider(), browserPopupRedirectResolver);
  }
  const user = auth.currentUser!;
  const ref = doc(db, 'rooms', input.room);
  await runTransaction(db, async tx => {
    const member = await tx.get(doc(ref, 'members', user.uid));
    const request = doc(ref, 'requests', user.uid);
    const previous = member.exists() ? member : await tx.get(request);
    if (!previous.exists()) tx.set(request, { person: input.person, email: user.email });
    else if (previous.data()!.person !== input.person) throw Error();
  });
  return user.uid;
}
export async function disconnectGuests() {
  await Promise.all([...connections.values()].map(({ auth }) => signOut(auth)));
}

export async function hostRoom(db: Firestore, id: string, data: SharedGroupData, currency: string, hostName: string) {
  const group = checkSharedGroup(data, null, []);
  checkSharedGroup({ ...group, self_id: group.people[0]!.id, people: [{ id: group.self_id, name: hostName }, ...group.people.slice(1)] }, null, []);
  if (group.people.some(p => p.name.toLowerCase() === hostName.toLowerCase())) throw Error();
  const ref = doc(db, 'rooms', id);
  await runTransaction(db, async tx => {
    if ((await tx.get(ref)).exists()) throw Error();
    tx.set(ref, { ...group, closed: false, currency, hostName, ids: [group.self_id, ...group.people.map(p => p.id)], created_at: serverTimestamp() });
  });
}

export async function approve(db: Firestore, room: string, uid: string, person: string) {
  const ref = doc(db, 'rooms', room);
  const request = doc(ref, 'requests', uid);
  await runTransaction(db, async tx => {
    const group = await tx.get(ref);
    const current = await tx.get(request);
    if (current.data()?.person !== person) throw Error();
    const seat = doc(ref, 'members', uid);
    if ((await tx.get(seat)).exists()) throw Error();
    // A seat is claimed once, including across simultaneous approvals in two tabs.
    const lock = doc(ref, 'seats', person);
    const prior = (await tx.get(lock)).data()?.uid;
    if (prior && (await tx.get(doc(ref, 'members', prior))).data()?.person === person) throw Error();
    if (!group.data()?.ids.includes(person)) throw Error();
    tx.set(lock, { uid });
    tx.set(seat, current.data()!);
    tx.delete(request);
  });
}

export async function changeEntry(db: Firestore, uid: string, group: SyncedSharedGroup, id: string,
  input: SharedEntryData | null, previous?: SyncedSharedEntry, repayments: readonly SyncedSharedEntry[] = []) {
  const ref = collection(db, 'rooms', group.id, 'entries');
  await runTransaction(db, async tx => {
    const target = doc(ref, id);
    const old = (await tx.get(target)).data();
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
    const { kind, amount_minor, date, description, payer_id, shares } = checkSharedEntry(input, group);
    tx.set(target, { kind, amount_minor, date, description, payer_id, shares, participants: shares.map(s => s.person_id), author: old?.author ?? uid,
      created_at: old?.created_at ?? serverTimestamp(), updated_at: serverTimestamp(), revision: (previous?.revision ?? 0) + 1 });
  });
}
