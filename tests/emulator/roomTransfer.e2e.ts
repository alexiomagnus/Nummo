// Two isolated Auth + Firestore pairs. Never accepts production hosts or projects.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initializeApp, deleteApp, type FirebaseApp } from 'firebase/app';
import { initializeAuth, connectAuthEmulator, GoogleAuthProvider, signInWithCredential } from 'firebase/auth';
import { WriteBatch, deleteField, connectFirestoreEmulator, initializeFirestore, getDocFromServer, getDocsFromServer, collection, doc, deleteDoc, updateDoc } from 'firebase/firestore';
import { hostRoom, accessRoom, approve, changeEntry, inviteRef, renewInvite, revoke } from '../../src/services/rooms.ts';
import { offer, cancel, removeOriginalEntries, transferRoom } from '../../src/services/roomTransfer.ts';

const apps: FirebaseApp[] = [];
const random = () => crypto.randomUUID();
async function account(second: boolean, name: string) {
  const projectId = second ? 'demo-second' : 'demo-first';
  const config = { projectId, apiKey: 'demo-key', appId: 'demo-app', authDomain: projectId + '.firebaseapp.com' };
  const app = initializeApp(config, random());
  apps.push(app);
  const auth = initializeAuth(app);
  connectAuthEmulator(auth, 'http://127.0.0.1:' + (second ? 19100 : 19099), { disableWarnings: true });
  const db = initializeFirestore(app, {});
  const port = second ? 18181 : 18180;
  connectFirestoreEmulator(db, '127.0.0.1', port);
  const { user } = await signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({
    sub: name + '-test', email: name + '@example.com', email_verified: true,
  })));
  if (name === (second ? 'fernando' : 'emma')) {
    const res = await fetch(`http://127.0.0.1:${port}/v1/projects/${projectId}/databases/(default)/documents/config/owner`, {
      method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields: { uid: { stringValue: user.uid } } }),
    });
    assert.ok(res.ok);
  }
  return { db, config, user };
}
test('migration across independent projects preserves authorship and rejects a different Google identity', async t => {
  t.after(async () => { await Promise.all(apps.map(deleteApp)); });
  const emma = await account(false, 'emma'), fernando = await account(false, 'fernando'), maria = await account(false, 'maria');
  const next = await account(true, 'fernando'), returning = await account(true, 'maria'), stranger = await account(true, 'stranger');
  const id = random(), a = random();
  const time = new Date().toISOString();
  await hostRoom(emma.db, id, a, 'Casa', 'EUR', 'Emma');
  await renewInvite(emma.db, id);
  const { code } = (await getDocFromServer(inviteRef(emma.db, id))).data()!;
  for (const [member, name] of [[fernando, 'Fernando'], [maria, 'Maria']] as const) {
    await accessRoom(member.db, member.user, { room: id, code, recover: false }, member === fernando, name);
    await approve(emma.db, id, member.user.uid);
  }
  const old = doc(emma.db, 'rooms', id);
  const people = (await getDocFromServer(old)).data()!.people as { id: string; name: string }[];
  assert.deepEqual(people.map(p => p.name), ['Fernando', 'Maria']);
  const c = people[1]!.id;
  const group = { name: 'Casa', self_id: a, people };
  const request = async () => {
    await offer(emma.db, id, emma.user, fernando.user.uid);
    return (await getDocFromServer(old)).data()!.transfer.attempt as string;
  };
  const denied = (p: Promise<unknown>) => assert.rejects(p, (e: any) => e.code === 'permission-denied');
  const first = await request();
  await denied(cancel(maria.db, id, first));
  await cancel(fernando.db, id, first);
  const entry = random();
  await changeEntry(maria.db, maria.user.uid, { ...group, id, revision: 1, created_at: time, updated_at: time }, entry, {
    group_id: id, date: '2026-12-01', description: 'Cena', amount_minor: 3000, payer_id: a,
    shares: [{ person_id: c, amount_minor: 3000 }], kind: 'expense', category_id: null, fund_id: null,
  }, undefined, [], 'Cibo');
  const before = (await getDocFromServer(doc(old, 'entries', entry))).data()!;
  const attempt = await request();
  const copy = () => transferRoom(fernando.db, id, attempt, next.db, next.config, fernando.user, next.user);
  await assert.rejects(transferRoom(fernando.db, id, attempt, next.db, next.config, fernando.user, stranger.user));
  const commit = WriteBatch.prototype.commit;
  let batches = 0;
  const interruption = t.mock.method(WriteBatch.prototype, 'commit', function (this: WriteBatch) {
    return ++batches === 3 ? Promise.reject(new Error('Interrupted')) : commit.call(this);
  });
  try { await assert.rejects(copy(), /Interrupted/); } finally { interruption.mock.restore(); }
  assert.equal((await getDocFromServer(old)).data()?.transfer.phase, 'copying');
  await denied(deleteDoc(doc(old, 'entries', entry)));
  await denied(getDocFromServer(doc(returning.db, 'rooms', attempt)));
  await copy();
  await copy();
  await denied(deleteDoc(doc(maria.db, 'rooms', id, 'entries', entry)));
  await denied(getDocFromServer(doc(maria.db, 'rooms', id, 'entries', entry)));
  await removeOriginalEntries(emma.db, id);
  assert.equal((await getDocsFromServer(collection(old, 'entries'))).size, 0);
  assert.equal((await getDocFromServer(doc(maria.db, 'rooms', id))).data()?.transfer.attempt, attempt);
  await assert.rejects(cancel(emma.db, id, attempt));
  await denied(updateDoc(old, { transfer: deleteField() }));
  const recovery = { room: attempt, person: c, recover: true };
  await assert.rejects(accessRoom(stranger.db, stranger.user, recovery, false, ''));
  await accessRoom(returning.db, returning.user, recovery, false, '');
  const entries = collection(returning.db, 'rooms', attempt, 'entries');
  const all = await getDocsFromServer(entries);
  assert.equal(all.size, 1);
  assert.deepEqual(all.docs[0]?.data(), { ...before, author: 'person:' + c });
  await denied(updateDoc(doc(returning.db, 'rooms', attempt), { closed: true }));
  await deleteDoc(doc(entries, entry));
  await revoke(next.db, attempt, 'members', returning.user.uid);
  await assert.rejects(accessRoom(returning.db, returning.user, recovery, false, ''));
  // Invited again by the new host: the same person as before the transfer.
  await renewInvite(next.db, attempt);
  const again = (await getDocFromServer(inviteRef(next.db, attempt))).data()!.code;
  await accessRoom(returning.db, returning.user, { room: attempt, code: again, recover: false }, false, 'Maria');
  await approve(next.db, attempt, returning.user.uid);
  assert.equal((await getDocFromServer(doc(next.db, 'rooms', attempt, 'members', returning.user.uid))).data()!.person, c);
});
