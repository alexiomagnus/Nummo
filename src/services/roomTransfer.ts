import { collection, deleteField, doc, getDocFromServer, getDocsFromServer, runTransaction, serverTimestamp,
  updateDoc, writeBatch, Timestamp, type DocumentData, type Firestore } from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { isUuid } from '../domain/contract.ts';
import { isCurrency } from '../domain/currency.ts';
import { parseSharedGroupData, parseSyncedSharedEntry, entryFitsGroup } from '../domain/sharedExpense.ts';
import { destinationCode } from './roomInvitation.ts';
import type { FirebaseWebConfig } from './backendConfig.ts';

export type Transfer = { phase: 'offer' | 'copying' | 'moved'; target: string; attempt: string; destination?: string; confirmed?: boolean };
export function googleId(user: User) {
  const id = user.providerData.find(provider => provider.providerId === 'google.com')?.uid;
  if (!id || !user.email) throw Error();
  return id;
}
export async function offer(db: Firestore, room: string, user: User, target: string) {
  const ref = doc(db, 'rooms', room);
  const attempt = crypto.randomUUID();
  const batch = writeBatch(db);
  batch.set(doc(ref, 'handoffs', attempt), { uid: user.uid, email: user.email, google: googleId(user) });
  batch.update(ref, { transfer: { phase: 'offer', attempt, target } });
  await batch.commit();
}
export async function cancel(db: Firestore, id: string, attempt: string) {
  const ref = doc(db, 'rooms', id);
  await runTransaction(db, async tx => {
    const current = (await tx.get(ref)).data()?.transfer;
    if (current?.attempt !== attempt || current.phase === 'moved') throw Error();
    tx.update(ref, { transfer: deleteField() });
  });
}

// Compare Firestore values without depending on map order or losing timestamp precision.
function canonical(value: unknown): string {
  if (value instanceof Timestamp) return 't' + value.seconds + '/' + value.nanoseconds;
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.entries(value).sort(([a],[b]) => a.localeCompare(b))
    .map(([k,v]) => JSON.stringify(k) + ':' + canonical(v)).join(',') + '}';
  return JSON.stringify(value);
}
function verify(actual: unknown, expected: unknown) {
  if (canonical(actual) !== canonical(expected)) throw Error('Transfer mismatch');
}

// The destination is private staging until the origin has irreversibly stopped
// accepting edits. A crash between commits can only leave both read-only.
export async function transferRoom(source: Firestore, room: string, attempt: string, target: Firestore,
  config: FirebaseWebConfig, sourceUser: User, targetUser: User) {
  if (config.projectId !== target.app.options.projectId || source.app.options.projectId === config.projectId
    || googleId(sourceUser) !== googleId(targetUser) || !isUuid(attempt)) throw Error();
  const origin = doc(source, 'rooms', room);
  const dest = doc(target, 'rooms', attempt);
  const owner = await getDocFromServer(doc(target, 'config', 'owner'));
  if (owner.data()?.uid !== targetUser.uid) throw Error();
  const destination = destinationCode(config);
  const move = { attempt, target: sourceUser.uid, destination };
  const data = await runTransaction(source, async tx => {
    const record = (await tx.get(origin)).data()!;
    const current = record.transfer;
    if (current?.attempt !== attempt || current.target !== sourceUser.uid || record.closed) throw Error();
    if (current.phase === 'offer') tx.update(origin, { transfer: { ...move, phase: 'copying' } });
    else if (current.destination !== destination) throw Error();
    return record;
  });
  const activate = async () => {
    const existing = (await getDocFromServer(dest)).data();
    if (existing?.previous?.room !== room || existing.previous.project !== source.app.options.projectId) throw Error();
    if (existing.stage) await updateDoc(dest, { stage: false });
    if (!data.transfer.confirmed) await updateDoc(origin, { 'transfer.confirmed': true });
  };
  if (data.transfer.phase === 'moved') return activate();
  const [accounts, pending, host, rows] = await Promise.all([
    getDocsFromServer(collection(origin, 'members')), getDocsFromServer(collection(origin, 'grants')),
    getDocFromServer(doc(origin, 'handoffs', attempt)), getDocsFromServer(collection(origin, 'entries')),
  ]);
  const group = parseSharedGroupData(data, true);
  const recipient = accounts.docs.find(r => r.id === sourceUser.uid)?.data();
  const next = group?.people.find(p => p.id === recipient?.person);
  if (!group || !next || !isCurrency(data.currency) || recipient?.google !== googleId(sourceUser)) throw Error();
  const roster = parseSharedGroupData({ name: group.name, self_id: next.id,
    people: [{ id: group.self_id, name: data.hostName }, ...group.people.filter(p => p.id !== next.id)] });
  if (!roster) throw Error();
  const writers = new Map<string,string>();
  const inherited = new Set<string>();
  const grants = new Map<string,DocumentData>();
  const people = new Set<string>();
  const register = (uid: string | null, account: DocumentData) => {
    const { google, person, email } = account;
    if (!google || !email || !isUuid(person) || people.has(person) || grants.has(google)) throw Error();
    people.add(person);
    if (uid) writers.set(uid, 'person:' + person);
    // A replacement in the same seat must not inherit an earlier account's edits.
    if (!uid || account.inherited || person === group.self_id) inherited.add('person:' + person);
    if (person === next.id) return;
    if (google === recipient.google) throw Error();
    grants.set(google, { person, email, google });
  };
  register(host.data()!.uid, { ...host.data(), person: group.self_id });
  for (const row of accounts.docs) register(row.id, row.data());
  for (const row of pending.docs) register(null, row.data());
  const entries = new Map<string,DocumentData>();
  for (const row of rows.docs) {
    const d = row.data();
    const entry = parseSyncedSharedEntry({ ...d, id: row.id, group_id: room, category_id: null, fund_id: null,
      created_at: d.created_at.toDate().toISOString(), updated_at: d.updated_at.toDate().toISOString() });
    if (!entry || !entryFitsGroup(entry, { ...group, id: room })) throw Error();
    const author = writers.get(d.author) ?? (inherited.has(d.author) ? d.author : 'former:' + row.id);
    entries.set(row.id, { ...d, author });
  }
  const header = { ...roster, hostName: next.name, ids: data.ids, currency: data.currency, closed: false, stage: true,
    previous: { project: source.app.options.projectId, room }, originalCreated: data.originalCreated ?? data.created_at };
  const existing = await getDocFromServer(dest);
  if (!existing.exists()) await writeBatch(target).set(dest, { ...header, created_at: serverTimestamp() }).commit();
  const { created_at: _, ...actual } = (await getDocFromServer(dest)).data()!;
  verify(actual, header);
  for (const [name, expected] of [['grants', grants], ['entries', entries]] as const) {
    const path = collection(dest, name);
    const copied = await getDocsFromServer(path);
    const missing = new Map(expected);
    for (const row of copied.docs) { verify(row.data(), expected.get(row.id)); missing.delete(row.id); }
    const items = [...missing];
    for (let i = 0; i < items.length; i += 100) {
      const batch = writeBatch(target);
      for (const [key, record] of items.slice(i, i + 100)) batch.set(doc(path, key), record);
      await batch.commit();
    }
    const result = await getDocsFromServer(path);
    if (result.size !== expected.size) throw Error();
    result.forEach(row => verify(row.data(), expected.get(row.id)));
  }
  await runTransaction(source, async tx => {
    verify((await tx.get(origin)).data()?.transfer, { ...move, phase: 'copying' });
    tx.update(origin, { transfer: { ...move, phase: 'moved' } });
  });
  await activate();
}

// Keep the forwarding address and memberships for people who were offline.
export async function removeOriginalEntries(db: Firestore, room: string) {
  const ref = doc(db, 'rooms', room);
  const old = (await getDocFromServer(ref)).data()?.transfer;
  if (old?.phase !== 'moved' || !old.confirmed) throw Error();
  const entries = (await getDocsFromServer(collection(ref, 'entries'))).docs;
  for (let i = 0; i < entries.length; i += 100) {
    const batch = writeBatch(db);
    for (const row of entries.slice(i, i + 100)) batch.delete(row.ref);
    await batch.commit();
  }
  await updateDoc(ref, { purged: true });
}
