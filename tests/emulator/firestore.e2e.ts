import { googleId } from '../../src/services/roomTransfer.ts';
import { emptyProfile, profileRef, saveProfile, seedProfile } from '../../src/services/profile.ts';
import { accessRoom, approve, changeEntry, closeRoom, hostRoom, inviteRef, renameRoom, renewInvite, revoke, saveMemberProfile, suspendInvite } from '../../src/services/rooms.ts';
import { encodeTrialPrices } from '../../src/domain/pricing.ts';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { initializeApp, deleteApp } from 'firebase/app';
import { initializeAuth, connectAuthEmulator, signInWithCredential, GoogleAuthProvider, signOut } from 'firebase/auth';
import { initializeFirestore, connectFirestoreEmulator, doc, setDoc, getDocFromServer, getDocsFromServer, collection, collectionGroup,
  updateDoc, deleteDoc, deleteField, serverTimestamp, Timestamp, WriteBatch, writeBatch, disableNetwork, enableNetwork, onSnapshot, terminate, waitForPendingWrites, query, where } from 'firebase/firestore';
import { createFirestoreStore } from '../../src/services/firestoreStore.ts';
import { checkOwnerAccess } from '../../src/services/ownerAccess.ts';
import { makeBackup, parseBackup } from '../../src/domain/backup.ts';
import { listPolicy, civilToday } from '../../src/domain/policy.ts';
import { dataOf, newDraft } from '../../src/domain/expense.ts';
import { newMerchant, type Merchant } from '../../src/domain/merchant.ts';
import { aiChatData, chatPolicy, type AiChat } from '../../src/domain/aiChat.ts';
import { applyReactivation } from '../../src/domain/reactivation.ts';
import { maxStatusChanges } from '../../src/domain/subscription.ts';
import { maxCalendarChanges } from '../../src/domain/recurrence.ts';
import { maxSkippedPayments } from '../../src/domain/skippedPayments.ts';
import { fundPolicy } from '../../src/domain/funds.ts';
import { currencyLocked, hasAmounts } from '../../src/domain/currency.ts';

// Status history of `count` entries of the longest kind ("YYYY-MM-DD:cancelled"), on increasing past days: with 1000,
// exactly the 20999 characters the Rules accept (size and regex both at their limit).
const statusHistory = (count: number, status: string) => Array.from({ length: count }, (_, i) =>
  `${new Date(Date.UTC(2000, 0, 1 + i)).toISOString().slice(0, 10)}:${status}`).join(';');
const longestStatuses = (count: number) => statusHistory(count, 'cancelled');
// The shortest kind ("YYYY-MM-DD:active"): 1001 of them stay under 20999 characters, so only the regex count refuses them.
const shortestStatuses = (count: number) => statusHistory(count, 'active');
// Fund schedules of `count` monthly entries of the longest kind, from 2016-01: with 120, exactly 2999 and 2399 characters.
const scheduleMonth = (i: number) => `${2016 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;
const longestRecharges = (count: number) => Array.from({ length: count }, (_, i) => `${scheduleMonth(i)}:99999999999:31:${i % 2 ? 'p' : 'a'}`).join(';');
const longestBudgets = (count: number) => Array.from({ length: count }, (_, i) => `${scheduleMonth(i)}:99999999999`).join(';');
await import('../../scripts/seed-demo.ts');
const projectId = 'demo-nummo';
const suffix = randomUUID().slice(0, 8);
async function client(name: string, sub?: string, project = projectId) {
  const app = initializeApp({ projectId: project, apiKey: 'demo-key', appId: 'demo-app' }, name);
  const auth = initializeAuth(app);
  connectAuthEmulator(auth, `http://127.0.0.1:${process.env.AUTH_PORT ?? 9099}`, { disableWarnings: true });
  const db = initializeFirestore(app, {});
  connectFirestoreEmulator(db, '127.0.0.1', Number(process.env.FIRESTORE_PORT ?? 8180));
  if (sub) await signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub, email: sub.endsWith('1') ? 'proprietario@example.com' : 'estraneo@example.com', email_verified: true })));
  return { app, auth, db, store: createFirestoreStore(db, auth.currentUser?.uid ?? 'demo-owner') };
}
const expense = () => ({ expense_id: randomUUID(), amount_minor: 1250, currency: 'EUR' as const, description: 'Caffè', category_id: null,
  expense_date: civilToday(), recurrence: null, price_changes: [], status_changes: [], fund_id: null, list_id: null, list_items: [], source: 'web_app' as const, schema_version: 1 as const });
const denied = (promise: Promise<unknown>) => assert.rejects(promise, (e: any) => e.code === 'permission-denied');
const deadline = <T>(promise: Promise<T>): Promise<T> => {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([promise, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Timeout test')), 15000); })]).finally(() => clearTimeout(timer));
};
test('Firestore personale: sicurezza, CRUD, sincronizzazione e migrazione', { timeout: 120000 }, async (t) => {
  const owner = await client('owner', '100000000000000000001');
  const second = await client('second', '100000000000000000001');
  const intruder = await client('intruder', '100000000000000000002');
  const anonymous = await client('anonymous');
  const otherProject = await client('other-project', undefined, 'demo-another');
  const uid = owner.auth.currentUser!.uid;
  assert.equal(uid, 'demo-owner');
  const ref = (id: string) => doc(owner.db, 'users', uid, 'expenses', id);
  const recoveryCopy = async () => {
    const at = new Date();
    return { at: at.toISOString(), json: makeBackup(await owner.store.exportSnapshot(), at) };
  };
  const replace = async (records: Parameters<typeof owner.store.importRecords>[0], categories: Parameters<typeof owner.store.importRecords>[1], budget?: Parameters<typeof owner.store.importRecords>[6]) =>
    owner.store.importRecords(records, categories, 'replace', [], [], [], budget, [], [], [], await recoveryCopy());

  try {
    await t.test('gruppo collaborativo: richiesta, approvazione, dati privati e revoca', async () => {
      const room = randomUUID(), self = randomUUID();
      const guest = intruder.auth.currentUser!;
      const group = doc(owner.db, 'rooms', room);
      const remote = doc(intruder.db, 'rooms', room);
      const request = doc(remote, 'requests', guest.uid);
      const member = doc(group, 'members', guest.uid);
      const account = { email: guest.email, google: googleId(guest), advanced: false };
      const code = async () => (await getDocFromServer(inviteRef(owner.db, room))).data()!.code as string;
      const ask = async (value: string, name = ' emma ') => accessRoom(intruder.db, guest, { room, code: value, recover: false }, false, name);
      await hostRoom(owner.db, room, self, 'Casa', 'EUR', 'Emma');
      await hostRoom(owner.db, room, self, 'Casa', 'EUR', 'Emma');
      await denied(getDocFromServer(remote));
      // No invitation yet, a wrong code, a replaced one, an expired one, a suspended one.
      await denied(ask(randomUUID()));
      await renewInvite(owner.db, room);
      const first = await code();
      await denied(getDocFromServer(inviteRef(intruder.db, room)));
      await denied(renewInvite(intruder.db, room));
      await denied(setDoc(inviteRef(owner.db, room), { code: first, created_at: Timestamp.fromMillis(Date.now() + 1e9) }));
      await denied(ask(randomUUID()));
      await renewInvite(owner.db, room);
      await denied(ask(first));
      const base = `http://127.0.0.1:${process.env.FIRESTORE_PORT ?? 8180}/v1/projects/${projectId}/databases/(default)/documents/rooms/${room}/invites/current`;
      const age = async (days: number) => assert.ok((await fetch(base, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: { code: { stringValue: await code() }, created_at: { timestampValue: new Date(Date.now() - days * 86_400_000).toISOString() } } }) })).ok);
      await age(7.01);
      await denied(ask(await code()));
      await age(6.9);
      const link = await code();
      await suspendInvite(owner.db, room);
      await denied(ask(link));
      await renewInvite(owner.db, room);
      const current = await code();
      const valid = { ...account, name: 'Maria', code: current };
      await denied(setDoc(request, { ...valid, email: 'fake@example.com' }));
      await denied(setDoc(request, { ...valid, name: '' }));
      await denied(setDoc(request, { ...valid, name: 'a'.repeat(41) }));
      await denied(setDoc(request, { ...valid, person: self }));
      await denied(setDoc(doc(remote, 'requests', 'someone-else'), valid));
      await ask(current);
      await suspendInvite(owner.db, room);
      await ask(current);
      await denied(setDoc(doc(remote, 'members', guest.uid), { ...account, person: self }));
      await denied(getDocFromServer(remote));
      // The host cannot let in an account that did not ask, nor put a member in their own seat.
      await denied(setDoc(doc(group, 'members', 'someone-else'), { ...account, person: self }));
      await denied(setDoc(member, { ...account, person: self }));
      await approve(owner.db, room, guest.uid);
      const roster = (await getDocFromServer(remote)).data()!;
      const people = roster.people as { id: string; name: string }[];
      assert.deepEqual(people.map((p) => p.name), ['emma 2']);
      const person = people[0]!.id;
      assert.deepEqual(roster.ids, [self, person]);
      await denied(updateDoc(group, { people: [], ids: [self] }));
      await denied(updateDoc(group, { people: [{ id: person, name: 'Altro' }] }));
      await denied(updateDoc(group, { people: [{ id: person, name: 'Altro' }, { id: self, name: 'X' }], ids: [self, person, randomUUID()] }));
      const extra = randomUUID();
      await denied(updateDoc(remote, { people: [...people, { id: extra, name: 'X' }], ids: [self, person, extra] }));
      const groupData = { name: 'Casa', self_id: self, people };
      await denied(getDocsFromServer(collection(intruder.db, 'users', uid, 'sharedEntries')));
      const entry = doc(remote, 'entries', randomUUID());
      const fields = { author: guest.uid, participants: [person], description: 'Cena', date: civilToday(), amount_minor: 500,
        kind: 'expense', payer_id: self, shares: [{ person_id: person, amount_minor: 500 }],
        revision: 1, created_at: serverTimestamp(), updated_at: serverTimestamp() };
      await denied(setDoc(entry, { ...fields, fund_id: randomUUID() }));
      await denied(setDoc(entry, { ...fields, amount_minor: 501 }));
      await denied(setDoc(entry, { ...fields, amount_minor: 1000, shares: [...fields.shares, ...fields.shares], participants: [person, person] }));
      const time = new Date().toISOString();
      await changeEntry(intruder.db, guest.uid, { ...groupData, id: room, created_at: time, updated_at: time, revision: 1 }, entry.id,
        { ...fields, kind: 'expense', group_id: room, fund_id: randomUUID(), category_id: randomUUID() });
      const stored = (await getDocFromServer(entry)).data()!;
      assert.ok(!('category_id' in stored) && !('fund_id' in stored));
      // A new entry sent twice stays one; with the same ID and another amount it is refused.
      const mine = { ...groupData, id: room, created_at: time, updated_at: time, revision: 1 }, twice = randomUUID();
      const dinner = { group_id: room, kind: 'expense' as const, description: 'Cena', date: '2026-12-01', amount_minor: 1000, payer_id: person,
        shares: [{ person_id: person, amount_minor: 1000 }], category_id: randomUUID(), fund_id: randomUUID() };
      for (let i = 0; i < 2; i++) await changeEntry(intruder.db, guest.uid, mine, twice, { ...dinner, merchant: 'Da Mario' }, undefined, [], 'Cibo');
      const kept = (await getDocFromServer(doc(remote, 'entries', twice))).data()!;
      assert.equal(kept.revision, 1);
      assert.deepEqual([kept.suggestion, kept.merchant], ['Cibo', 'Da Mario']);
      for (const merchant of ['', ' Bar', 'Da  Mario', 'a\nb', 'x'.repeat(61), 5]) await denied(setDoc(doc(remote, 'entries', randomUUID()), { ...fields, merchant }));
      await denied(setDoc(doc(remote, 'entries', randomUUID()), { ...fields, kind: 'settlement', description: '', merchant: 'Bar' }));
      // The largest group with every optional field stays within the limit of expressions.
      const setIds = async (ids: string[]) => assert.ok((await fetch(`${base.replace('/invites/current', '')}?updateMask.fieldPaths=ids`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: { ids: { arrayValue: { values: ids.map(stringValue => ({ stringValue })) } } } }) })).ok);
      const crowd = [self, person, ...Array.from({ length: 8 }, () => randomUUID())];
      await setIds(crowd);
      const full = doc(remote, 'entries', randomUUID());
      const crowded = { ...fields, amount_minor: 1000, participants: crowd, shares: crowd.map(person_id => ({ person_id, amount_minor: 100 })), suggestion: 'x'.repeat(40), merchant: 'é'.repeat(60) };
      await setDoc(full, crowded);
      await updateDoc(full, { merchant: 'Bar', revision: 2, updated_at: serverTimestamp() });
      await deleteDoc(full);
      const hosted = doc(group, 'entries', randomUUID());
      await setDoc(hosted, { ...crowded, author: uid });
      await updateDoc(hosted, { merchant: deleteField(), revision: 2, updated_at: serverTimestamp() });
      await deleteDoc(hosted);
      await denied(setDoc(full, { ...crowded, shares: crowded.shares.map((s, i) => i === 9 ? { ...s, extra: 1 } : s) }));
      await denied(setDoc(full, { ...crowded, shares: crowded.shares.map((s, i) => ({ ...s, amount_minor: i === 8 ? -100 : i === 9 ? 300 : 100 })) }));
      await setIds([self, person]);
      await assert.rejects(changeEntry(intruder.db, guest.uid, mine, twice, { ...dinner, amount_minor: 2000, shares: [{ person_id: person, amount_minor: 2000 }] }));
      await deleteDoc(doc(remote, 'entries', twice));
      await denied(updateDoc(entry, { revision: 3, updated_at: serverTimestamp() }));
      // Each one writes only their own name and picture; the roster and its IDs stay.
      const card = { name: 'Maria', picture: 'avatar:orbits' };
      const profile = (c: typeof owner, who: string) => doc(c.db, 'rooms', room, 'profiles', who);
      await saveMemberProfile(intruder.db, room, person, card);
      await saveMemberProfile(owner.db, room, self, { name: 'Emma B', picture: `data:image/jpeg;base64,${'A'.repeat(20_000)}` });
      assert.equal((await getDocsFromServer(collection(intruder.db, 'rooms', room, 'profiles'))).size, 2);
      await saveMemberProfile(intruder.db, room, person, { name: '', picture: 'https://lh3.googleusercontent.com/a/ACg8oc_x-y=s96-c' });
      await denied(saveMemberProfile(intruder.db, room, self, card));
      await denied(saveMemberProfile(owner.db, room, person, card));
      await denied(deleteDoc(profile(intruder, self)));
      await denied(getDocFromServer(profile(anonymous, person)));
      for (const bad of [{ ...card, name: 'a'.repeat(41) }, { ...card, name: ' Maria' }, { ...card, picture: 'https://example.com/x.png' }, { ...card, picture: 'data:image/svg+xml,<svg/>' },
        { ...card, picture: `data:image/jpeg;base64,${'A'.repeat(30_000)}` }, { ...card, person: self }, { name: 'Maria' }]) await denied(setDoc(profile(intruder, person), bad));
      assert.deepEqual((await getDocFromServer(remote)).data()!.people, people);
      await revoke(owner.db, room, 'members', guest.uid);
      assert.equal((await getDocFromServer(profile(owner, person))).exists(), false);
      await denied(saveMemberProfile(intruder.db, room, person, card));
      await denied(getDocFromServer(entry));
      await denied(deleteDoc(entry));
      // Back in the group: the same person, not a second one.
      await renewInvite(owner.db, room);
      await ask(await code(), 'Altro nome');
      await approve(owner.db, room, guest.uid);
      assert.deepEqual((await getDocFromServer(remote)).data()!.people, people);
      assert.equal((await getDocFromServer(member)).data()!.person, person);
      await ask(randomUUID());
      // Only the host renames, one valid name at a time and never over a name not seen.
      await denied(renameRoom(intruder.db, room, 'Casa', 'Mia'));
      for (const name of ['', ' Casa', 'a\nb', 'x'.repeat(41), 5]) await denied(updateDoc(group, { name }));
      await denied(updateDoc(group, { name: 'Casa nuova', currency: 'USD' }));
      await renameRoom(owner.db, room, 'Casa', 'Casa nuova');
      await renameRoom(owner.db, room, 'Casa', 'Casa nuova');
      await assert.rejects(renameRoom(owner.db, room, 'Casa', 'Altra'));
      assert.equal((await getDocFromServer(remote)).data()!.name, 'Casa nuova');
      await denied(closeRoom(intruder.db, room));
      await closeRoom(owner.db, room);
      await denied(renameRoom(owner.db, room, 'Casa nuova', 'Casa'));
      await denied(getDocFromServer(entry));
      await denied(updateDoc(group, { closed: false }));
    });
    await t.test('profilo: i campi di due dispositivi non si sovrascrivono, estranei esclusi', async () => {
      const read = async () => (await getDocFromServer(profileRef(owner.db, uid))).data();
      await deleteDoc(profileRef(owner.db, uid));
      await seedProfile(owner.db, uid, { name: 'Emma', image: '' });
      assert.deepEqual(await read(), { name: 'Emma' });
      await seedProfile(second.db, uid, { name: 'Vecchio', image: '{"kind":"avatar","avatar":"drop"}' });
      assert.deepEqual(await read(), { name: 'Emma', image: '{"kind":"avatar","avatar":"drop"}' });
      await Promise.all([saveProfile(owner.db, uid, { name: 'Emma B' }), saveProfile(second.db, uid, { image: '' })]);
      assert.deepEqual(await read(), { name: 'Emma B', image: '' });
      await denied(saveProfile(owner.db, uid, { name: 'a'.repeat(41) }));
      await denied(saveProfile(owner.db, uid, { image: 'a'.repeat(200_101) }));
      await denied(setDoc(profileRef(owner.db, uid), { name: 'Emma', email: 'x' }));
      for (const c of [anonymous, intruder]) {
        await denied(getDocFromServer(profileRef(c.db, uid)));
        await denied(saveProfile(c.db, uid, { name: 'X' }));
      }
    });
    await t.test('non autenticati, estranei, altri namespace e autopromozione negati', async () => {
      for (const c of [anonymous, intruder]) {
        await denied(getDocsFromServer(collection(c.db, 'users', uid, 'expenses')));
        await denied(setDoc(doc(c.db, 'config', 'owner'), { uid: c.auth.currentUser?.uid ?? 'x' }));
        await denied(setDoc(doc(c.db, 'users', uid, 'expenses', randomUUID()), {}));
      }
      await denied(getDocsFromServer(collection(owner.db, 'users', 'other-user', 'expenses')));
      await denied(getDocsFromServer(collection(otherProject.db, 'users', uid, 'expenses')));
      await denied(getDocFromServer(doc(owner.db, 'operations', 'anything')));
    });
    await t.test('controllo del proprietario: schermata "privato" solo per gli altri account', async () => {
      assert.equal(await checkOwnerAccess(owner.db, uid), 'owner');
      assert.equal(await checkOwnerAccess(intruder.db, intruder.auth.currentUser!.uid), 'denied');
      assert.equal(await checkOwnerAccess(anonymous.db, 'nessuno'), 'denied');
    });
    await t.test('provider diverso da Google negato anche per UID proprietario', async () => {
      const app = initializeApp({ projectId, apiKey: 'demo-key', appId: 'demo-app' }, 'password-client');
      const db = initializeFirestore(app, {});
      connectFirestoreEmulator(db, '127.0.0.1', Number(process.env.FIRESTORE_PORT ?? 8180), { mockUserToken: { sub: uid, firebase: { sign_in_provider: 'password', identities: {} } } });
      try { await denied(getDocsFromServer(collection(db, 'users', uid, 'expenses'))); }
      finally { await terminate(db); await deleteApp(app); }
    });
    await t.test('creazione, lettura in seconda sessione, modifica e conflitto obsoleto', async () => {
      const request = expense();
      const receipt = await owner.store.createExpense(request);
      assert.equal(receipt.expense_id, request.expense_id);
      const data = (await second.store.exportSnapshot()).expenses.find((r) => r.id === request.expense_id)!;
      assert.equal(data.amount_minor, 1250);
      const { expense_id, ...payload } = request;
      await owner.store.updateExpense(data, { ...payload, amount_minor: 2300 });
      await assert.rejects(second.store.updateExpense(data, { ...payload, amount_minor: 100 }), /altra sessione/);
      const updated = (await second.store.exportSnapshot()).expenses.find((r) => r.id === data.id)!;
      assert.equal(updated.revision, 2);
      assert.equal(updated.amount_minor, 2300);
      await assert.rejects(owner.store.removeExpense(data), /altra sessione/);
      await owner.store.removeExpense(updated);
      assert.equal((await getDocFromServer(ref(data.id))).exists(), false);
    });
    await t.test('regole: campi, importi, date, revisioni e timestamp verificati sul server', async () => {
      // Raw documents in the stored shape: no `status_changes` unless a series has one (see firestoreStore).
      const { expense_id, status_changes: _, fund_id: _fund, list_id: _list, list_items: _items, ...data } = expense();
      const valid = { ...data, created_at: serverTimestamp(), updated_at: serverTimestamp(), revision: 1 };
      for (const patch of [{ amount_minor: 1.5 }, { amount_minor: 0 }, { amount_minor: 100000000000 }, { currency: 'usd' }, { currency: 'EURO' },
        { expense_date: '2025-02-30' }, { expense_date: '2099-01-01' }, { category_id: 'invalid' }, { recurrence: 'daily' },
        { description: '' }, { admin: true }, { revision: 2 }, { created_at: 'date' }, { updated_at: Timestamp.fromMillis(1) }]) {
        await denied(setDoc(ref(randomUUID()), { ...valid, ...patch }));
      }
      // The largest amount (999.999.999,99 € since 22 November) is accepted.
      await setDoc(ref(randomUUID()), { ...valid, amount_minor: 99999999999 });
      // Another main currency, and the date of a device whose day began before ours (up to UTC+14); two days ahead is never a payment.
      const other = randomUUID();
      const currencyRef = doc(owner.db, 'users', uid, 'settings', 'currency');
      await denied(setDoc(ref(other), { ...valid, currency: 'CHF' }));
      await setDoc(currencyRef, { currency: 'CHF' });
      await denied(setDoc(ref(randomUUID()), valid));
      await setDoc(ref(other), { ...valid, currency: 'CHF' });
      await deleteDoc(ref(other));
      await deleteDoc(currencyRef);
      const ahead = randomUUID();
      const easternmost = new Date(Date.now() + 14 * 3_600_000 - 60_000).toISOString().slice(0, 10);
      await setDoc(ref(ahead), { ...valid, expense_date: easternmost });
      await deleteDoc(ref(ahead));
      await denied(setDoc(ref(randomUUID()), { ...valid, expense_date: new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10) }));
      for (const key of Object.keys(valid)) {
        const missing = { ...valid } as Record<string, unknown>;
        delete missing[key];
        await denied(setDoc(ref(randomUUID()), missing));
      }
      await setDoc(ref(expense_id), valid);
      await denied(updateDoc(ref(expense_id), { amount_minor: 1, updated_at: serverTimestamp() }));
      await denied(updateDoc(ref(expense_id), { revision: 2, created_at: Timestamp.fromMillis(1), updated_at: serverTimestamp() }));
      await denied(setDoc(ref(expense_id), valid));
    });
    await t.test('piano prezzi: variazioni validate dalle regole, storico stabile dopo la modifica', async () => {
      const { expense_id, ...data } = expense();
      const series = { ...data, recurrence: 'yearly' as const, expense_date: '2025-03-12', amount_minor: 600, price_changes: [{ index: 1, amount_minor: 1200, once: false }] };
      const { status_changes: _status, fund_id: _fund, list_id: _list, list_items: _items, ...storedSeries } = series;
      const valid = { ...storedSeries, created_at: serverTimestamp(), updated_at: serverTimestamp(), revision: 1 };
      const change = { index: 2, amount_minor: 1500, once: true };
      const { price_changes: _, ...withoutField } = valid;
      for (const key of ['index', 'amount_minor', 'once']) {
        const missing = { ...change } as Record<string, unknown>;
        delete missing[key];
        await denied(setDoc(ref(randomUUID()), { ...valid, price_changes: [missing] }));
      }
      await denied(setDoc(ref(randomUUID()), { ...valid, price_changes: [{ ...change, extra: true }] }));
      for (const patch of [{ price_changes: [{ ...change, index: 0 }] }, { price_changes: [{ ...change, index: 5000 }] }, { price_changes: [{ ...change, amount_minor: 0 }] },
        { price_changes: [{ ...change, amount_minor: 1.5 }] }, { price_changes: [{ ...change, once: 'si' }] }, { price_changes: [{ ...change, extra: 1 }] },
        { price_changes: [{ index: 2, amount_minor: 5 }] }, { price_changes: Array.from({ length: 9 }, (_, i) => ({ index: i + 1, amount_minor: 100, once: false })) },
        { price_changes: 'x' }, { price_changes: [1] }, { recurrence: null }]) {
        await denied(setDoc(ref(randomUUID()), { ...valid, ...patch }));
      }
      await denied(setDoc(ref(randomUUID()), withoutField));
      // Occurrence numbers up to 4999 (999 until 22 November), in the list form of schema 1 too.
      const highIndex = randomUUID();
      await setDoc(ref(highIndex), { ...valid, price_changes: [{ ...change, index: 4999 }] });
      await deleteDoc(ref(highIndex));
      await setDoc(ref(randomUUID()), { ...valid, price_changes: Array.from({ length: 8 }, (_, i) => ({ index: i + 1, amount_minor: 100, once: false })) });
      await owner.store.createExpense({ expense_id, ...series });
      const saved = (await owner.store.exportSnapshot()).expenses.find((r) => r.id === expense_id)!;
      assert.deepEqual(saved.price_changes, [{ index: 1, amount_minor: 1200, once: false }]);
      const next = { ...series, price_changes: [...series.price_changes, change] };
      await owner.store.updateExpense(saved, next);
      const updated = (await owner.store.exportSnapshot()).expenses.find((r) => r.id === expense_id)!;
      assert.equal(updated.amount_minor, 600);
      assert.deepEqual(updated.price_changes, next.price_changes);
      await owner.store.removeExpense(updated);
    });
    await t.test('budget Rules: annullamento e nuove variazioni su abbonamenti con categoria, fondo ed esercente', async () => {
      // Regression of December 2026: v1 series with category, fund and merchant could not be cancelled (expression limit).
      const prices = (count: number) => Array.from({ length: count }, (_, i) => ({ index: i + 1, amount_minor: 2000 + i, once: false }));
      const full = { amount_minor: 2300, currency: 'EUR', description: 'TEST abbonamento completo', category_id: randomUUID(), expense_date: '2025-01-28',
        recurrence: 'monthly', fund_id: randomUUID(), merchant_id: 'm-test esercente', status_changes: '2025-01-28:active;2025-06-01:cancelled;2025-07-01:active',
        skipped_payments: '2,5,9', source: 'web_app', schema_version: 1, created_at: serverTimestamp(), updated_at: serverTimestamp(), revision: 1 };
      const rewrite = async (id: string, patch: Record<string, unknown>) => {
        const current = (await getDocFromServer(ref(id))).data()!;
        return setDoc(ref(id), { ...current, ...patch, updated_at: serverTimestamp(), revision: current.revision + 1 });
      };
      const cancel = async (id: string) => {
        const current = (await getDocFromServer(ref(id))).data()!;
        return rewrite(id, { status_changes: `${current.status_changes};${civilToday()}:cancelled` });
      };
      const created: string[] = [];
      try {
        for (const count of [0, 1, 4, 8]) {
          const id = randomUUID();
          created.push(id);
          await setDoc(ref(id), { ...full, price_changes: prices(count) });
          await cancel(id);
          assert.match((await getDocFromServer(ref(id))).data()!.status_changes, /:cancelled$/);
        }
        const id = randomUUID();
        created.push(id);
        await setDoc(ref(id), { ...full, price_changes: prices(7) });
        await rewrite(id, { price_changes: prices(8) });
        assert.equal((await getDocFromServer(ref(id))).data()!.price_changes.length, 8);
        // Checks skipped for unchanged groups still run for every key that changes or disappears.
        for (const patch of [{ price_changes: [{ index: 0, amount_minor: 1, once: false }] }, { price_changes: [...prices(8), { index: 9, amount_minor: 1, once: false }] },
          { description: ' TEST' }, { category_id: 'x' }, { fund_id: 'x' }, { merchant_id: 'x' }, { expense_date: '2025-02-30' }, { status_changes: 'x' },
          { skipped_payments: 'x' }, { recurrence: null }, { schema_version: 2 }, { calendar_changes: '3:2025-04-01:m' }, { first_payment_date: '2025-02-28' }]) {
          await denied(rewrite(id, patch));
        }
        for (const key of ['description', 'amount_minor', 'currency', 'expense_date', 'recurrence', 'price_changes', 'schema_version', 'source']) {
          const current = (await getDocFromServer(ref(id))).data()!;
          const { [key]: _, ...withoutKey } = current;
          await denied(setDoc(ref(id), { ...withoutKey, updated_at: serverTimestamp(), revision: current.revision + 1 }));
        }
        await cancel(id);
      } finally {
        for (const id of created) await deleteDoc(ref(id));
      }
    });
    await t.test('prova gratuita: CRUD, versione, date future, storico protetto e budget Rules', async () => {
      const { expense_id, ...base } = expense();
      const data = { ...base, recurrence: 'monthly' as const, first_payment_date: '2099-12-09', schema_version: 2 as const };
      await owner.store.createExpense({ expense_id, ...data });
      let saved = (await owner.store.exportSnapshot()).expenses.find(r => r.id === expense_id)!;
      assert.equal(saved.first_payment_date, data.first_payment_date);
      assert.deepEqual(parseBackup(JSON.parse(makeBackup({ expenses: [saved], categories: [] }))).expenses[0]!.first_payment_date, data.first_payment_date);
      await owner.store.updateExpense(saved, { ...data, amount_minor: 1399, first_payment_date: '2099-12-19' });
      saved = (await owner.store.exportSnapshot()).expenses.find(r => r.id === expense_id)!;
      assert.equal(saved.amount_minor, 1399);
      const backup = parseBackup(JSON.parse(makeBackup({ expenses: [saved], categories: [] })));
      await owner.store.removeExpense(saved);
      await owner.store.importRecords(backup.expenses, []);
      await owner.store.importRecords(backup.expenses, []);
      saved = (await owner.store.exportSnapshot()).expenses.find(r => r.id === expense_id)!;
      assert.equal(saved.first_payment_date, '2099-12-19');
      assert.equal(saved.revision, 1, 'identical trial import is skipped');
      assert.equal((await getDocFromServer(ref(expense_id))).data()!.price_changes, '');
      const { fund_id: _f, list_id: _l, list_items: _li, status_changes: _s, ...stored } = data;
      const raw = { ...stored, price_changes: '', created_at: serverTimestamp(), updated_at: serverTimestamp(), revision: 1 };
      for (const patch of [{ recurrence: null }, { amount_minor: 0 }, { schema_version: 1 },
        { first_payment_date: null }, { first_payment_date: base.expense_date }, { first_payment_date: '2027-02-30' },
        { first_payment_date: '2100-01-01' }, { price_changes: [] }, { price_changes: '0:100:0' },
        { price_changes: '1:0:0' }, { price_changes: '1:100000000000:0' }, { price_changes: '1:100:true' },
        { price_changes: Array.from({ length: 9 }, (_, i) => `${i + 1}:100:0`).join(';') }]) await denied(setDoc(ref(randomUUID()), { ...raw, ...patch }));
      await denied(updateDoc(ref(expense_id), { first_payment_date: base.expense_date, updated_at: serverTimestamp(), revision: saved.revision + 1 }));
      const pastId = randomUUID();
      const past = { ...data, expense_date: '2026-01-01', first_payment_date: '2026-01-02' };
      await owner.store.createExpense({ ...past, expense_id: pastId });
      const historic = (await owner.store.exportSnapshot()).expenses.find(r => r.id === pastId)!;
      await owner.store.updateExpense(historic, { ...past, description: 'TEST prova terminata' });
      for (const patch of [{ first_payment_date: '2026-01-03' }, { expense_date: '2025-12-31' }, { amount_minor: 1500 }, { recurrence: 'yearly' }]) {
        await denied(updateDoc(ref(pastId), { ...patch, updated_at: serverTimestamp(), revision: historic.revision + 2 }));
      }
      // The worst supported combination remains writable with a trial as well.
      const worstId = randomUUID();
      const worst = { ...raw, expense_date: '2026-01-01', first_payment_date: '2099-12-09', fund_id: randomUUID(),
        status_changes: longestStatuses(maxStatusChanges),
        price_changes: encodeTrialPrices(Array.from({ length: 8 }, (_, i) => ({ index: i + 1, amount_minor: 100, once: false }))) };
      t.diagnostic('trial budget: create');
      await setDoc(ref(worstId), worst);
      t.diagnostic('trial budget: update description');
      await updateDoc(ref(worstId), { description: 'TEST budget trial', updated_at: serverTimestamp(), revision: 2 });
      t.diagnostic('trial budget: update future date and price');
      await updateDoc(ref(worstId), { first_payment_date: '2099-12-19', amount_minor: 1500, updated_at: serverTimestamp(), revision: 3 });
      t.diagnostic('trial budget: create ended trial');
      await setDoc(ref(randomUUID()), { ...worst, first_payment_date: '2026-01-02' });
      // The eve of the first payment, seen from Rome: the price and the date can still change.
      const eveId = randomUUID();
      const { category_id: _c, ...eve } = raw;
      const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
      await setDoc(ref(eveId), { ...eve, category_id: null, expense_date: '2026-01-01', first_payment_date: tomorrow });
      await updateDoc(ref(eveId), { amount_minor: 1500, first_payment_date: '2099-12-19', updated_at: serverTimestamp(), revision: 2 });
      await deleteDoc(ref(eveId));
      const ordinaryId = randomUUID();
      await owner.store.createExpense({ ...base, expense_id: ordinaryId });
      await denied(updateDoc(ref(ordinaryId), { schema_version: 2, recurrence: 'monthly', first_payment_date: '2099-12-09', updated_at: serverTimestamp(), revision: 2 }));
      for (const id of [expense_id, pastId, worstId, ordinaryId]) await deleteDoc(ref(id));
    });
    await t.test('preferenze archivio: migrazione, sincronizzazione e autorizzazioni', async () => {
      const defaultsRef = doc(owner.db, 'users', uid, 'settings', 'preferredDefaults');
      const sharedFund = randomUUID();
      const legacy = { expense: randomUUID(), list: '', fund: sharedFund };
      const list = randomUUID();
      const fund = randomUUID();
      await owner.store.savePreferredDefaults({}, legacy);
      await second.store.savePreferredDefaults({}, { ...legacy, expense: randomUUID() });
      const storedLegacy = { expense: legacy.expense, list: '', fund: sharedFund };
      assert.deepEqual((await getDocFromServer(defaultsRef)).data(), storedLegacy);
      let stop: () => void = () => {};
      const received = new Promise<void>((resolve, reject) => {
        stop = second.store.watchPreferredDefaults((value) => {
          if (value?.expense === legacy.expense && value.list === list && value.fund === fund) resolve();
        }, reject);
      });
      try {
        await Promise.all([
          owner.store.savePreferredDefaults({ list }, legacy),
          second.store.savePreferredDefaults({ fund }, legacy),
        ]);
        await deadline(received);
      } finally { stop(); }
      assert.deepEqual((await getDocFromServer(defaultsRef)).data(), { ...storedLegacy, list, fund });
      await setDoc(defaultsRef, { ...storedLegacy, list, fund, listFund: sharedFund });
      await owner.store.savePreferredDefaults({ expense: '' }, legacy);
      assert.deepEqual((await getDocFromServer(defaultsRef)).data(), { expense: '', list, fund });
      await denied(setDoc(defaultsRef, { ...storedLegacy, fund: 'invalid' }));
      await denied(setDoc(defaultsRef, { ...storedLegacy, listFund: 'invalid' }));
      await denied(setDoc(defaultsRef, { ...legacy, extra: true }));
      for (const other of [intruder, anonymous]) {
        const ref = doc(other.db, 'users', uid, 'settings', 'preferredDefaults');
        await denied(getDocFromServer(ref));
        await denied(setDoc(ref, legacy));
      }
      await owner.store.savePreferredDefaults({ expense: '', list: '', fund: '' }, legacy);
      await second.store.savePreferredDefaults({}, legacy);
      assert.deepEqual((await getDocFromServer(defaultsRef)).data(), { expense: '', list: '', fund: '' });
    });
    await t.test('valuta dell’archivio: regole, scelta solo senza importi, seconda sessione, backup e unione', async () => {
      const currencyRef = doc(owner.db, 'users', uid, 'settings', 'currency');
      for (const c of [anonymous, intruder]) {
        await denied(getDocFromServer(doc(c.db, 'users', uid, 'settings', 'currency')));
        await denied(setDoc(doc(c.db, 'users', uid, 'settings', 'currency'), { currency: 'CHF' }));
      }
      for (const bad of [{ currency: 'chf' }, { currency: 'FRANC' }, { currency: 1 }, {}, { currency: 'CHF', admin: true }]) await denied(setDoc(currencyRef, bad));
      const before = await owner.store.exportSnapshot();
      assert.equal(before.currency, 'EUR');
      if (hasAmounts(before)) await assert.rejects(owner.store.saveCurrency('CHF'), new RegExp(currencyLocked.slice(0, 30)));
      // The same currency can always be written: it fixes the choice.
      await owner.store.saveCurrency('EUR');
      const seen = await new Promise((resolve, reject) => { const stop = second.store.watchCurrency((value) => { if (value.confirmed) { setTimeout(() => stop()); resolve(value.saved); } }, reject); });
      assert.equal(seen, 'EUR');
      const id = randomUUID();
      const { expense_id: _id, ...data } = expense();
      const francs = { ...data, id, currency: 'CHF' as const, created_at: '2026-01-01T10:00:00.000Z' };
      const importFrancs = (mode: 'merge' | 'replace', recovery?: Awaited<ReturnType<typeof recoveryCopy>>) =>
        owner.store.importRecords([francs], [], mode, [], [], [], undefined, [], [], [], recovery, undefined, 'CHF');
      await setDoc(ref(randomUUID()), (({ expense_id: _e, status_changes: _s, fund_id: _f, list_id: _l, list_items: _i, ...stored }) => ({ ...stored, created_at: serverTimestamp(), updated_at: serverTimestamp(), revision: 1 }))(expense()));
      await assert.rejects(importFrancs('merge'));
      const original = await owner.store.exportSnapshot();
      const copy = await recoveryCopy();
      await importFrancs('replace', copy);
      const replaced = await owner.store.exportSnapshot();
      assert.equal(replaced.currency, 'CHF');
      assert.deepEqual(replaced.expenses.map((e) => [e.id, e.currency]), [[id, 'CHF']]);
      const back = parseBackup(JSON.parse(copy.json));
      await owner.store.importRecords(back.expenses, back.categories, 'replace', back.funds, back.movements, back.lists, back.budget, back.merchants, back.templates, back.receipts, await recoveryCopy(), back.shared, back.currency);
      const restored = await owner.store.exportSnapshot();
      assert.equal(restored.currency, 'EUR');
      assert.equal(restored.expenses.length, original.expenses.length);
      await deleteDoc(currencyRef);
    });
    await t.test('viaggi: regole, revisioni, valuta bloccata con spese, importo originale, backup ed eliminazione che lascia le spese', async () => {
      const id = randomUUID();
      const data = { name: 'Londra', currency: 'GBP' as const, start_date: '2026-12-24', end_date: '2099-12-30', rate: '1.1955', archived: false };
      const tripRef = doc(owner.db, 'users', uid, 'trips', id);
      const stamp = { created_at: serverTimestamp(), updated_at: serverTimestamp(), revision: 1 };
      for (const bad of [{ name: ' Londra' }, { name: '' }, { currency: 'gbp' }, { start_date: '2026-02-30' }, { end_date: '2026-12-23' }, { rate: '0' }, { rate: '0.0' }, { rate: '1.20' }, { rate: 1.2 }, { fixed_rate: false }, { country: 'gb' }, { archived: 'no' }, { admin: true }]) {
        await denied(setDoc(tripRef, { ...data, ...bad, ...stamp }));
      }
      await denied(setDoc(doc(intruder.db, 'users', uid, 'trips', id), { ...data, ...stamp }));
      await owner.store.saveTrip(id, data);
      await owner.store.saveTrip(id, data); // Repeated after an uncertain outcome.
      const listed = async () => (await owner.store.exportSnapshot()).trips.find((trip) => trip.id === id)!;
      const trip = await listed();
      assert.equal(trip.revision, 1);
      const request = { ...expense(), trip_id: id, amount_minor: 5798, original: { currency: 'GBP' as const, amount_minor: 4850, rate: '1.1955' } };
      await owner.store.createExpense(request);
      assert.equal((await getDocFromServer(ref(request.expense_id))).data()!.original, 'GBP:4850:1.1955');
      const saved = (await owner.store.exportSnapshot()).expenses.find((e) => e.id === request.expense_id)!;
      assert.deepEqual([saved.trip_id, saved.original], [id, request.original]);
      const rewrite = async (patch: Record<string, unknown>) => { const current = (await getDocFromServer(ref(saved.id))).data()!; return setDoc(ref(saved.id), { ...current, ...patch, updated_at: serverTimestamp(), revision: current.revision + 1 }); };
      for (const bad of [{ trip_id: 'x' }, { original: 'GBP:0:1.2' }, { original: 'GBP:10:0' }, { original: 'GBP:10' }, { original: 'gbp:10:1.2' }, { original: { currency: 'GBP' } }, { recurrence: 'monthly' }]) await denied(rewrite(bad));
      await assert.rejects(owner.store.saveTrip(id, { ...data, currency: 'USD' }, trip), /non si può cambiare/);
      const other = randomUUID();
      await owner.store.saveTrip(other, { ...data, country: 'GB', fixed_rate: true });
      const fixed = async () => (await owner.store.exportSnapshot()).trips.find((item) => item.id === other)!;
      const byHand = await fixed();
      assert.deepEqual([byHand.fixed_rate, byHand.country], [true, 'GB']);
      await owner.store.saveTrip(other, data, byHand);
      assert.deepEqual(['fixed_rate' in await fixed(), 'country' in await fixed()], [false, false]);
      await owner.store.removeTrip(await fixed());
      await owner.store.saveTrip(id, { ...data, rate: '1.2', archived: true }, trip);
      await assert.rejects(owner.store.saveTrip(id, data, trip), /cambiati/);
      // Correcting the charge, then taking the expense out of the trip: the optional fields disappear from the document.
      const { id: _id, created_at: _c, updated_at: _u, revision: _r, ...fields } = saved;
      await owner.store.updateExpense(saved, { ...fields, amount_minor: 5900, original: { ...request.original, rate: '1.2164948454' } });
      const corrected = (await owner.store.exportSnapshot()).expenses.find((e) => e.id === saved.id)!;
      const { trip_id: _t, original: _o, ...plain } = fields;
      await owner.store.updateExpense(corrected, plain);
      const cleared = (await getDocFromServer(ref(saved.id))).data()!;
      assert.equal('trip_id' in cleared || 'original' in cleared, false);
      await owner.store.updateExpense((await owner.store.exportSnapshot()).expenses.find((e) => e.id === saved.id)!, fields);
      const backup = parseBackup(JSON.parse(makeBackup(await owner.store.exportSnapshot())));
      assert.equal(backup.trips?.find((item) => item.id === id)?.rate, '1.2');
      await owner.store.removeTrip(await listed());
      const left = await owner.store.exportSnapshot();
      assert.equal(left.trips.length, 0);
      assert.equal(left.expenses.find((e) => e.id === saved.id)?.trip_id, id);
      await owner.store.importRecords([], [], 'merge', [], [], [], undefined, [], [], [], undefined, undefined, undefined, backup.trips);
      assert.equal((await listed()).name, 'Londra');
      await owner.store.removeTrip(await listed());
      await deleteDoc(ref(saved.id));
    });
    await t.test('budget mensile generale: regole, revisioni, esportazione, unione senza sovrascritture e sostituzione', async () => {
      const budgetRef = doc(owner.db, 'users', uid, 'settings', 'budget');
      const schedule = [{ month: '2026-11', amount_minor: 30000 }];
      await deleteDoc(budgetRef);
      assert.deepEqual((await owner.store.exportSnapshot()).budget, []);
      // Rules: only the `budget` document, exact fields, compact schedule, server revision and time.
      for (const [target, data] of [
        [doc(owner.db, 'users', uid, 'settings', 'altro'), { budgets: '', revision: 1, updated_at: serverTimestamp() }],
        [budgetRef, { budgets: '2026-11:30000', revision: 2, updated_at: serverTimestamp() }],
        [budgetRef, { budgets: '2026-11:30000', revision: 1, updated_at: serverTimestamp(), extra: true }],
        [budgetRef, { budgets: '2026-11:30000', revision: 1 }],
        [budgetRef, { budgets: [{ month: '2026-11', amount_minor: 30000 }], revision: 1, updated_at: serverTimestamp() }],
        [budgetRef, { budgets: '2026-11:x', revision: 1, updated_at: serverTimestamp() }],
        [budgetRef, { budgets: '2026-11:30000;', revision: 1, updated_at: serverTimestamp() }],
        [budgetRef, { budgets: '2026-11:123456789012', revision: 1, updated_at: serverTimestamp() }],
        [budgetRef, { budgets: longestBudgets(fundPolicy.maxChanges + 1), revision: 1, updated_at: serverTimestamp() }],
        [budgetRef, { budgets: Array.from({ length: fundPolicy.maxChanges + 1 }, (_, i) => `${scheduleMonth(i)}:1`).join(';'), revision: 1, updated_at: serverTimestamp() }],
        [budgetRef, { budgets: '', revision: 1, updated_at: Timestamp.fromDate(new Date('2020-01-01')) }],
      ] as const) await denied(setDoc(target, data));
      await denied(setDoc(doc(intruder.db, 'users', uid, 'settings', 'budget'), { budgets: '', revision: 1, updated_at: serverTimestamp() }));
      await denied(getDocFromServer(doc(intruder.db, 'users', uid, 'settings', 'budget')));
      await setDoc(budgetRef, { budgets: '', revision: 1, updated_at: serverTimestamp() }); // empty = no budget is valid
      await deleteDoc(budgetRef);
      // 120 entries of the longest kind (24 until 22 November): 2399 characters, accepted.
      assert.equal(longestBudgets(fundPolicy.maxChanges).length, 2399);
      await setDoc(budgetRef, { budgets: longestBudgets(fundPolicy.maxChanges), revision: 1, updated_at: serverTimestamp() });
      await deleteDoc(budgetRef);
      // Store: first save requires no document, later saves the revision seen; a stale one is a conflict.
      await owner.store.saveBudget(schedule, null);
      assert.equal((await getDocFromServer(budgetRef)).data()!.budgets, '2026-11:30000');
      await assert.rejects(owner.store.saveBudget(schedule, null), /cambiati in un’altra sessione/);
      const seen = await new Promise<any>((resolve, reject) => { const stop = owner.store.watchBudget((value) => { stop(); resolve(value); }, reject); });
      assert.deepEqual(seen.budget.budgets, schedule);
      const next = [...schedule, { month: '2026-12', amount_minor: 45000 }];
      await owner.store.saveBudget(next, seen.budget);
      await assert.rejects(owner.store.saveBudget(schedule, seen.budget), /cambiati in un’altra sessione/);
      await denied(updateDoc(budgetRef, { revision: 9, updated_at: serverTimestamp() }));
      assert.deepEqual((await owner.store.exportSnapshot()).budget, next);
      // Backup: exported with the data, merge never overwrites a different saved budget, an identical one is skipped.
      const snapshot = await owner.store.exportSnapshot();
      const file = parseBackup(JSON.parse(makeBackup(snapshot)));
      assert.deepEqual(file.budget, next);
      assert.equal((await owner.store.previewImport(file)).merge.setBudget, null);
      const different = [{ month: '2026-11', amount_minor: 99900 }];
      assert.equal((await owner.store.previewImport({ ...file, budget: different })).merge.conflicts.some((c) => c.kind === 'budget'), true);
      await assert.rejects(owner.store.importRecords([], [], 'merge', [], [], [], different), /Importazione bloccata/);
      assert.deepEqual((await owner.store.exportSnapshot()).budget, next, 'nothing was written');
      // Merge fills an empty budget; replace makes it equal to the file (and to "none" when the file has none).
      await deleteDoc(budgetRef);
      await owner.store.importRecords([], [], 'merge', [], [], [], different);
      assert.deepEqual((await owner.store.exportSnapshot()).budget, different);
      await replace([], [], next);
      assert.deepEqual((await owner.store.exportSnapshot()).budget, next);
      await replace([], [], []);
      assert.deepEqual((await owner.store.exportSnapshot()).budget, []);
      await deleteDoc(budgetRef);
    });
    await t.test('riattivazione con nuovo giorno: annullamento, ripresa con calendario nuovo (schema 3) e secondo ciclo', async () => {
      const { expense_id, ...base } = expense();
      const series = { ...base, recurrence: 'monthly' as const, expense_date: '2026-01-05', amount_minor: 999, status_changes: [] };
      await owner.store.createExpense({ expense_id, ...series });
      let saved = (await owner.store.exportSnapshot()).expenses.find((r) => r.id === expense_id)!;
      const cancelled = applyReactivation({ ...series, status_changes: [{ date: '2026-03-10', status: 'cancelled' }] }, '2026-05-18', true);
      assert.ok(cancelled.ok);
      await owner.store.updateExpense(saved, { ...series, status_changes: [{ date: '2026-03-10', status: 'cancelled' }] });
      saved = (await owner.store.exportSnapshot()).expenses.find((r) => r.id === expense_id)!;
      await owner.store.updateExpense(saved, { ...dataOf(saved), status_changes: cancelled.status_changes, calendar_changes: cancelled.calendar_changes, schema_version: 3 });
      saved = (await owner.store.exportSnapshot()).expenses.find((r) => r.id === expense_id)!;
      const raw = (await getDocFromServer(ref(expense_id))).data()!;
      assert.equal(raw.schema_version, 3);
      assert.equal(raw.calendar_changes, '5:2026-05-18:m');
      assert.equal(raw.status_changes, '2026-03-10:cancelled;2026-05-17:active');
      assert.deepEqual(saved.calendar_changes, cancelled.calendar_changes);
      // A second cancellation and reactivation add a change to the first: the field only grows.
      const again = applyReactivation({ ...saved, status_changes: [...saved.status_changes!, { date: '2026-07-20', status: 'cancelled' }] }, '2026-10-02', true);
      assert.ok(again.ok);
      await owner.store.updateExpense(saved, { ...dataOf(saved), status_changes: again.status_changes, calendar_changes: again.calendar_changes, schema_version: 3 });
      saved = (await owner.store.exportSnapshot()).expenses.find((r) => r.id === expense_id)!;
      assert.equal(saved.calendar_changes?.length, 2);
      await owner.store.removeExpense(saved);
    });
    await t.test('riattivazione "come prima" lo stesso giorno: schema e calendario originali', async () => {
      const { expense_id, ...base } = expense();
      const series = { ...base, recurrence: 'monthly' as const, expense_date: '2026-01-05', status_changes: [{ date: '2026-03-10', status: 'cancelled' as const }] };
      await owner.store.createExpense({ expense_id, ...series, status_changes: [] });
      let saved = (await owner.store.exportSnapshot()).expenses.find((r) => r.id === expense_id)!;
      await owner.store.updateExpense(saved, series);
      saved = (await owner.store.exportSnapshot()).expenses.find((r) => r.id === expense_id)!;
      const result = applyReactivation(saved, '2026-03-10', false);
      assert.ok(result.ok);
      const { ok: _, ...changes } = result;
      await owner.store.updateExpense(saved, { ...dataOf(saved), ...changes });
      saved = (await owner.store.exportSnapshot()).expenses.find((r) => r.id === expense_id)!;
      assert.equal(saved.schema_version, 1);
      assert.equal(saved.calendar_changes, undefined);
      assert.equal(saved.status_changes!.at(-1)?.status ?? 'active', 'active');
      await owner.store.removeExpense(saved);
    });
    await t.test('frequenza: calendario con cambi (schema 3), compatibilità, storico, versione non regredibile e budget Rules', async () => {
      const { expense_id, ...base } = expense();
      const series = { ...base, recurrence: 'monthly' as const, expense_date: '2026-08-15', amount_minor: 999 };
      const changes = [{ index: 3, start: '2026-12-01', recurrence: 'yearly' as const }];
      await owner.store.createExpense({ expense_id, ...series });
      let saved = (await owner.store.exportSnapshot()).expenses.find((r) => r.id === expense_id)!;
      assert.equal(saved.schema_version, 1);
      assert.equal((await getDocFromServer(ref(expense_id))).data()!.calendar_changes, undefined, 'un abbonamento senza cambi non scrive il campo');
      // The series becomes schema 3: prices become the compact string, the switch is one string, past payments are untouched.
      await owner.store.updateExpense(saved, { ...series, schema_version: 3, calendar_changes: changes, price_changes: [{ index: 4, amount_minor: 1299, once: false }] });
      saved = (await owner.store.exportSnapshot()).expenses.find((r) => r.id === expense_id)!;
      assert.equal(saved.schema_version, 3);
      assert.deepEqual(saved.calendar_changes, changes);
      assert.deepEqual(saved.price_changes, [{ index: 4, amount_minor: 1299, once: false }]);
      const rawDoc = (await getDocFromServer(ref(expense_id))).data()!;
      assert.equal(rawDoc.calendar_changes, '3:2026-12-01:y');
      assert.equal(rawDoc.price_changes, '4:1299:0');
      assert.equal(rawDoc.recurrence, 'monthly', 'la frequenza di base non cambia');
      // Backup v6 round trip, then an identical import is skipped.
      const backup = parseBackup(JSON.parse(makeBackup({ expenses: [saved], categories: [] })));
      await owner.store.removeExpense(saved);
      await owner.store.importRecords(backup.expenses, []);
      await owner.store.importRecords(backup.expenses, []);
      saved = (await owner.store.exportSnapshot()).expenses.find((r) => r.id === expense_id)!;
      assert.deepEqual(saved.calendar_changes, changes);
      assert.equal(saved.revision, 1, 'identical import is skipped');
      // Second switch (replacing nothing: a later index) and a rewrite of the first one while it is still pending.
      const two = [...changes, { index: 4, start: '2027-12-02', recurrence: 'weekly' as const }];
      await owner.store.updateExpense(saved, { ...series, schema_version: 3, calendar_changes: two, price_changes: saved.price_changes });
      saved = (await owner.store.exportSnapshot()).expenses.find((r) => r.id === expense_id)!;
      assert.deepEqual(saved.calendar_changes, two);
      // Malformed or misplaced switches are denied by the Rules, whatever the client does.
      const { fund_id: _f, list_id: _l, list_items: _li, status_changes: _s, ...storedBase } = series;
      const raw = { ...storedBase, schema_version: 3, price_changes: '', created_at: serverTimestamp(), updated_at: serverTimestamp(), revision: 1 };
      await setDoc(ref(randomUUID()), { ...raw, calendar_changes: '3:2026-12-01:y' });
      await setDoc(ref(randomUUID()), raw); // schema 3 without switches or trial is valid too
      for (const patch of [{ calendar_changes: '' }, { calendar_changes: '3:2026-12-01:x' }, { calendar_changes: '0:2026-12-01:y' }, { calendar_changes: '3:2026-12-1:y' },
        { calendar_changes: '3:2026-12-01:y;' }, { calendar_changes: [{ index: 3, start: '2026-12-01', recurrence: 'yearly' }] }, { calendar_changes: 7 },
        { calendar_changes: Array.from({ length: 101 }, (_, i) => `${i + 1}:2026-12-01:y`).join(';') }, { calendar_changes: '5000:2026-12-01:y' },
        { calendar_changes: '10000:2026-12-01:y' },
        { calendar_changes: '3:2026-12-01:y', price_changes: [] }, { calendar_changes: '3:2026-12-01:y', recurrence: null },
        { calendar_changes: '3:2026-12-01:y', schema_version: 1 }, { calendar_changes: '3:2026-12-01:y', schema_version: 2 },
        { calendar_changes: '3:2026-12-01:y', schema_version: 4 }, { schema_version: 3, recurrence: null }, { schema_version: 3, first_payment_date: '2027-02-30' }]) {
        await denied(setDoc(ref(randomUUID()), { ...raw, ...patch }));
      }
      // A series never goes back to an older version, and its switches are never dropped or shortened.
      await denied(updateDoc(ref(expense_id), { schema_version: 1, price_changes: [], updated_at: serverTimestamp(), revision: saved.revision + 1 }));
      await denied(updateDoc(ref(expense_id), { calendar_changes: deleteField(), updated_at: serverTimestamp(), revision: saved.revision + 1 }));
      await denied(updateDoc(ref(expense_id), { calendar_changes: '3:2026-12-01:y', updated_at: serverTimestamp(), revision: saved.revision + 1 }));
      // Trial series switching to version 3 keeps its first payment; an ordinary series cannot gain a trial through it.
      const trialId = randomUUID();
      const trial = { ...series, expense_date: '2026-01-01', first_payment_date: '2099-12-09', schema_version: 2 as const };
      await owner.store.createExpense({ ...trial, expense_id: trialId });
      const trialSaved = (await owner.store.exportSnapshot()).expenses.find((r) => r.id === trialId)!;
      await owner.store.updateExpense(trialSaved, { ...trial, schema_version: 3, calendar_changes: [{ index: 1, start: '2099-12-20', recurrence: 'weekly' }] });
      const afterTrial = (await owner.store.exportSnapshot()).expenses.find((r) => r.id === trialId)!;
      assert.equal(afterTrial.first_payment_date, '2099-12-09');
      assert.equal(afterTrial.schema_version, 3);
      await denied(updateDoc(ref(expense_id), { first_payment_date: '2099-12-09', updated_at: serverTimestamp(), revision: saved.revision + 1 }));
      // The worst supported combination stays writable: 8 prices with 4-digit indexes and the largest amount (151 characters),
      // 1000 statuses of the longest kind (20999), 100 switches with 4-digit indexes (1799), 1000 removed payments of 4 digits
      // (4999), fund, trial and the longest merchant ID.
      assert.equal(longestStatuses(maxStatusChanges).length, 20999);
      const switches = (base: number) => Array.from({ length: maxCalendarChanges }, (_, i) => `${base + i}:2099-12-31:${'wmy'[i % 3]}`).join(';');
      assert.equal(switches(4900).length, 1799);
      const longestSkipped = Array.from({ length: maxSkippedPayments }, (_, i) => 3999 + i).join(',');
      assert.equal(longestSkipped.length, 4999);
      const longestPrices = encodeTrialPrices(Array.from({ length: 8 }, (_, i) => ({ index: 4992 + i, amount_minor: 99999999999, once: true })));
      assert.equal(longestPrices.length, 151);
      const worstId = randomUUID();
      const worst = { ...raw, expense_date: '2026-01-01', first_payment_date: '2099-12-09', fund_id: randomUUID(),
        status_changes: longestStatuses(maxStatusChanges),
        price_changes: longestPrices, calendar_changes: switches(4900),
        skipped_payments: longestSkipped, merchant_id: 'm-' + '%25'.repeat(60) };
      t.diagnostic('frequency budget: create');
      await setDoc(ref(worstId), worst);
      t.diagnostic('frequency budget: update description');
      await updateDoc(ref(worstId), { description: 'TEST budget frequenza', updated_at: serverTimestamp(), revision: 2 });
      t.diagnostic('frequency budget: update calendar');
      await updateDoc(ref(worstId), { calendar_changes: switches(4899).replace('4899:', '4800:'), updated_at: serverTimestamp(), revision: 3 });
      // Document size in the worst case: far below Firestore's 1 MiB.
      const worstSize = JSON.stringify((await getDocFromServer(ref(worstId))).data()).length;
      t.diagnostic(`worst expense: ~${worstSize} bytes as JSON`);
      assert.ok(worstSize < 40_000);
      for (const id of [expense_id, trialId, worstId]) await deleteDoc(ref(id));
    });
    await t.test('abbonamenti: stati validati dalle regole, campo assente compatibile, storico invariato', async () => {
      const { expense_id, ...data } = expense();
      const series = { ...data, recurrence: 'monthly' as const, expense_date: '2026-01-05', amount_minor: 999, status_changes: [] };
      const { fund_id: _fund, list_id: _list, list_items: _items, ...storedSeries } = series;
      const valid = { ...storedSeries, created_at: serverTimestamp(), updated_at: serverTimestamp(), revision: 1 };
      // Stored form: one string "date:status;…" (see subscription.ts / firestore.rules).
      const longest = longestStatuses(maxStatusChanges);
      for (const patch of [{ status_changes: '2026-03-10:stopped' }, { status_changes: '10/03/2026:paused' }, { status_changes: '' },
        { status_changes: '2026-03-10:paused;' }, { status_changes: [{ date: '2026-03-10', status: 'paused' }] }, { status_changes: `${longest};2099-12-31:paused` }, { status_changes: longestStatuses(maxStatusChanges + 1) },
        { status_changes: shortestStatuses(maxStatusChanges + 1) }, { status_changes: `${shortestStatuses(maxStatusChanges)};2099-12-31:x` },
        { recurrence: null, price_changes: [], status_changes: '2026-03-10:paused' }]) {
        await denied(setDoc(ref(randomUUID()), { ...valid, ...patch }));
      }
      assert.ok(shortestStatuses(maxStatusChanges + 1).length < 20999, '1001 voci brevi: solo il conteggio della regex le rifiuta');
      const shortest = randomUUID();
      await setDoc(ref(shortest), { ...valid, status_changes: shortestStatuses(maxStatusChanges) });
      await deleteDoc(ref(shortest));
      // Worst case for the expression budget: 1000 statuses together with eight price changes.
      const { status_changes: _, ...legacy } = valid;
      const legacyWorstId = randomUUID();
      await setDoc(ref(legacyWorstId), { ...legacy, fund_id: randomUUID(), status_changes: longest, price_changes: Array.from({ length: 8 }, (_, i) => ({ index: i + 1, amount_minor: 100, once: false })) });
      await updateDoc(ref(legacyWorstId), { description: 'TEST budget legacy', updated_at: serverTimestamp(), revision: 2 });
      await deleteDoc(ref(legacyWorstId));
      await setDoc(ref(randomUUID()), legacy);
      await owner.store.createExpense({ expense_id, ...series });
      const raw = (await getDocFromServer(ref(expense_id))).data()!;
      assert.ok(!('status_changes' in raw), 'campo omesso quando vuoto');
      const saved = (await owner.store.exportSnapshot()).expenses.find((r) => r.id === expense_id)!;
      assert.deepEqual(saved.status_changes, []);
      const paused = { ...series, status_changes: [{ date: '2026-03-10', status: 'cancelled' as const }] };
      await owner.store.updateExpense(saved, paused);
      const afterPause = (await owner.store.exportSnapshot()).expenses.find((r) => r.id === expense_id)!;
      assert.deepEqual(afterPause.status_changes, paused.status_changes);
      assert.equal((await getDocFromServer(ref(expense_id))).data()!.status_changes, '2026-03-10:cancelled');
      assert.equal(afterPause.revision, saved.revision + 1);
      // Back to no status at all (same-day resume): the stored field is removed.
      await owner.store.updateExpense(afterPause, series);
      assert.ok(!('status_changes' in (await getDocFromServer(ref(expense_id))).data()!));
      await assert.rejects(owner.store.updateExpense(afterPause, paused), /cambiati in un’altra sessione/);
      const file = parseBackup(JSON.parse(makeBackup({ expenses: [afterPause], categories: [] })));
      assert.deepEqual(file.expenses[0]!.status_changes, paused.status_changes);
      const latest = (await owner.store.exportSnapshot()).expenses.find((r) => r.id === expense_id)!;
      await owner.store.removeExpense(latest);
    });
    await t.test('pagamenti eliminati: regole sulla stringa compatta, solo per le serie, salvataggio, rimozione del campo e backup', async () => {
      const { expense_id, ...data } = expense();
      const series = { ...data, recurrence: 'monthly' as const, expense_date: '2026-01-05', amount_minor: 999 };
      const { fund_id: _fund, list_id: _list, list_items: _items, status_changes: _status, ...storedSeries } = series;
      const valid = { ...storedSeries, created_at: serverTimestamp(), updated_at: serverTimestamp(), revision: 1 };
      await setDoc(ref(randomUUID()), { ...valid, skipped_payments: '0,3,12' });
      assert.ok(Array.from({ length: maxSkippedPayments + 1 }, (_, i) => i).join(',').length < 4999);
      const thousand = randomUUID();
      await setDoc(ref(thousand), { ...valid, skipped_payments: Array.from({ length: maxSkippedPayments }, (_, i) => i).join(',') });
      await deleteDoc(ref(thousand));
      for (const patch of [{ skipped_payments: '' }, { skipped_payments: '1,' }, { skipped_payments: 'a' }, { skipped_payments: '12345' }, { skipped_payments: [1, 2] },
        // 1001 short numbers stay under the 4999 characters: only the count (split) refuses them. 5000 is out of range.
        { skipped_payments: Array.from({ length: maxSkippedPayments + 1 }, (_, i) => i).join(',') }, { skipped_payments: '5000' }, { skipped_payments: '3,9999' },
        { recurrence: null, price_changes: [], skipped_payments: '0' }]) {
        await denied(setDoc(ref(randomUUID()), { ...valid, ...patch }));
      }
      await owner.store.createExpense({ expense_id, ...series });
      const saved = (await owner.store.exportSnapshot()).expenses.find((r) => r.id === expense_id)!;
      assert.ok(!('skipped_payments' in (await getDocFromServer(ref(expense_id))).data()!), 'campo assente senza pagamenti eliminati');
      await owner.store.updateExpense(saved, { ...series, skipped_payments: [1, 4] });
      assert.equal((await getDocFromServer(ref(expense_id))).data()!.skipped_payments, '1,4');
      const skipped = (await owner.store.exportSnapshot()).expenses.find((r) => r.id === expense_id)!;
      assert.deepEqual(skipped.skipped_payments, [1, 4]);
      assert.deepEqual(parseBackup(JSON.parse(makeBackup({ expenses: [skipped], categories: [] }))).expenses[0]!.skipped_payments, [1, 4]);
      // Back to a one-off expense: the stored field is removed (it is valid only for series).
      await owner.store.updateExpense(skipped, { ...series, recurrence: null });
      assert.ok(!('skipped_payments' in (await getDocFromServer(ref(expense_id))).data()!));
      await owner.store.removeExpense((await owner.store.exportSnapshot()).expenses.find((r) => r.id === expense_id)!);
    });
    await t.test('categorie uniche, rinomina, icone, conflitti ed eliminazione atomica', async () => {
      const id = randomUUID();
      await denied(setDoc(doc(owner.db, 'users', uid, 'categories', id), { label: 'Senza indice', icon: null, name_key: 'n-senza indice', revision: 1, updated_at: serverTimestamp() }));
      await owner.store.saveCategory(id, `Caffè / tè % ${suffix}`, 'coffee');
      let c = (await owner.store.exportSnapshot()).categories.find((c) => c.id === id)!;
      await assert.rejects(second.store.saveCategory(randomUUID(), `CAFFÈ / TÈ % ${suffix}`, null), /già/);
      await denied(setDoc(doc(owner.db, 'users', uid, 'categoryNames', c.name_key), { category_id: randomUUID() }));
      await owner.store.saveCategory(id, `Bevande ${suffix}`, 'key', c);
      await assert.rejects(second.store.saveCategory(id, 'Vecchio', null, c), /altra sessione/);
      const openedRevision = c.revision;
      c = (await owner.store.exportSnapshot()).categories.find((c) => c.id === id)!;
      assert.equal(c.label, `Bevande ${suffix}`);
      assert.equal(c.icon, 'key');
      assert.equal(c.revision, openedRevision + 1);
      // Retired icons stay valid for existing categories (not offered by the picker any more).
      await owner.store.saveCategory(randomUUID(), `Divano ${suffix}`, 'sofa');
      await denied(deleteDoc(doc(owner.db, 'users', uid, 'categories', id)));
      await owner.store.removeCategory(c);
      await owner.store.saveCategory(randomUUID(), `Bevande ${suffix}`, null);
      const results = await Promise.allSettled([owner.store.saveCategory(randomUUID(), `Unica ${suffix}`, null), second.store.saveCategory(randomUUID(), `unica ${suffix}`, null)]);
      assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    });
    await t.test('offline: snapshot pendente, nessuna conferma anticipata, riconnessione una sola spesa', async () => {
      await disableNetwork(owner.db);
      const request = expense();
      let confirmed = false;
      const pendingSeen = new Promise<void>((resolve) => {
        const off = onSnapshot(ref(request.expense_id), { includeMetadataChanges: true }, (s) => {
          if (s.metadata.hasPendingWrites) { off(); resolve(); }
        });
      });
      const write = owner.store.createExpense(request).then(() => { confirmed = true; });
      await deadline(pendingSeen);
      assert.equal(confirmed, false);
      await enableNetwork(owner.db);
      await deadline(write);
      const all = (await second.store.exportSnapshot()).expenses;
      assert.equal(all.filter((r) => r.id === request.expense_id).length, 1);
    });
    await t.test('migrazione ripetibile, ID e date preservati, conflitti senza sovrascrittura', async () => {
      const { expense_id, ...payload } = expense();
      const cats = [{ id: randomUUID(), label: `Migrata ${suffix}`, icon: null }];
      const records = [{ ...payload, id: expense_id, category_id: cats[0]!.id, recurrence: 'monthly' as const,
        expense_date: '2025-01-31', price_changes: [{ index: 1, amount_minor: 1500, once: false }], created_at: '2025-01-01T00:00:00.000Z' }];
      const backup = parseBackup(JSON.parse(makeBackup({ expenses: records, categories: cats })));
      await owner.store.importRecords(backup.expenses, backup.categories);
      await owner.store.importRecords(backup.expenses, backup.categories);
      await owner.store.importRecords(records, cats);
      const preview = await owner.store.previewImport(backup);
      assert.deepEqual([preview.merge.addExpenses.length, preview.merge.sameExpenses, preview.merge.conflicts.length], [0, 1, 0]);
      await assert.rejects(owner.store.importRecords([{ ...records[0]!, amount_minor: 1 }], cats), /Importazione bloccata: 1 elementi/);
      // A category with the same name but another ID becomes the saved one: no second category, the expense points to it.
      const categoriesBefore = (await owner.store.exportSnapshot()).categories.length;
      const twin = randomUUID();
      const elsewhere = { ...(({ expense_id, ...data }) => ({ ...data, id: expense_id }))(expense()), category_id: twin, created_at: '2025-02-01T00:00:00.000Z' };
      await owner.store.importRecords([elsewhere], [{ id: twin, label: cats[0]!.label, icon: null }]);
      const joined = await owner.store.exportSnapshot();
      assert.equal(joined.categories.length, categoriesBefore);
      assert.equal(joined.expenses.find((r) => r.id === elsewhere.id)?.category_id, cats[0]!.id);
      const all = (await owner.store.exportSnapshot()).expenses;
      assert.equal(all.find((r) => r.id === expense_id)?.created_at, records[0]!.created_at);
      assert.equal(all.find((r) => r.id === expense_id)?.amount_minor, 1250);
      assert.equal(all.filter((r) => r.id === expense_id).length, 1);
      assert.deepEqual(all.find((r) => r.id === expense_id)?.price_changes, records[0]!.price_changes);
    });
    await t.test('fondi: regole, revisioni, movimenti idempotenti, fund_id nelle spese e assegnazione esplicita', async () => {
      const fundRef = (id: string) => doc(owner.db, 'users', uid, 'funds', id);
      const movementRef = (id: string) => doc(owner.db, 'users', uid, 'movements', id);
      const today = civilToday();
      const month = today.slice(0, 7);
      const data = { name: `Vita ${suffix}`, icon: 'laptop' as const, color: 2, initial_minor: 50000, start_date: today,
        recharges: [{ month, amount_minor: 30000, day: 1, active: true }], budgets: [{ month, amount_minor: 25000 }], budget_exceptions: [], archived: false };
      const stored = { name: data.name, icon: data.icon, color: 2, initial_minor: 50000, start_date: today, recharges: `${month}:30000:1:a`,
        budgets: `${month}:25000`, budget_exceptions: '', archived: false, created_at: serverTimestamp(), updated_at: serverTimestamp(), revision: 1 };
      for (const patch of [{ name: '' }, { name: ' x' }, { color: 12 }, { initial_minor: -1 }, { initial_minor: 1.5 }, { start_date: '2099-01-01' },
        { recharges: '2026-01:0:1:x' }, { recharges: [] }, { budgets: '2026-01:1;' }, { icon: 'nope' }, { archived: 'no' }, { revision: 2 }, { extra: 1 },
        { recharges: longestRecharges(fundPolicy.maxChanges + 1) }, { recharges: Array.from({ length: fundPolicy.maxChanges + 1 }, (_, i) => `${scheduleMonth(i)}:1:1:a`).join(';') },
        { budgets: longestBudgets(fundPolicy.maxChanges + 1) }, { budget_exceptions: longestBudgets(fundPolicy.maxChanges + 1) }]) {
        await denied(setDoc(fundRef(randomUUID()), { ...stored, ...patch }));
      }
      for (const c of [intruder, anonymous]) await denied(setDoc(doc(c.db, 'users', uid, 'funds', randomUUID()), stored));
      // The longest schedules (120 entries each: 2999 + 2399 + 2399 characters) are accepted, created and updated.
      assert.equal(longestRecharges(fundPolicy.maxChanges).length, 2999);
      const fullFund = randomUUID();
      const longestSchedules = { recharges: longestRecharges(fundPolicy.maxChanges), budgets: longestBudgets(fundPolicy.maxChanges), budget_exceptions: longestBudgets(fundPolicy.maxChanges) };
      await setDoc(fundRef(fullFund), { ...stored, ...longestSchedules });
      await updateDoc(fundRef(fullFund), { name: `Pieno ${suffix}`, updated_at: serverTimestamp(), revision: 2 });
      await deleteDoc(fundRef(fullFund));
      const id = randomUUID();
      await owner.store.saveFund(id, data);
      const raw = (await getDocFromServer(fundRef(id))).data()!;
      assert.equal(raw.recharges, `${month}:30000:1:a`);
      let saved = (await second.store.exportSnapshot()).funds.find((f) => f.id === id)!;
      assert.deepEqual(saved.recharges, data.recharges);
      await owner.store.saveFund(id, { ...data, archived: true }, saved);
      await assert.rejects(second.store.saveFund(id, { ...data, name: 'Altro' }, saved), /altra sessione/);
      saved = (await owner.store.exportSnapshot()).funds.find((f) => f.id === id)!;
      assert.deepEqual([saved.archived, saved.revision], [true, 2]);
      await assert.rejects(owner.store.saveFund(id, { ...data, start_date: '2025-01-01' }, saved), /data di inizio/);
      await denied(updateDoc(fundRef(id), { start_date: '2025-01-01', revision: 3, updated_at: serverTimestamp() }));
      await owner.store.saveFund(id, { ...data, archived: false }, saved);
      // Movements: one document each, created once even when the same request is repeated; a change keeps kind and creation time.
      const other = randomUUID();
      await owner.store.saveFund(other, { ...data, name: `Risparmi ${suffix}`, recharges: [], budgets: [] });
      const transfer = { kind: 'transfer' as const, amount_minor: 20000, date: today, to_fund_id: id, from_fund_id: other, note: 'Per l’affitto' };
      const movementId = randomUUID();
      await owner.store.createMovement(movementId, transfer);
      await owner.store.createMovement(movementId, transfer);
      await assert.rejects(owner.store.createMovement(movementId, { ...transfer, amount_minor: 1 }), /altra sessione/);
      assert.equal((await owner.store.exportSnapshot()).movements.filter((m) => m.id === movementId).length, 1);
      for (const patch of [{ amount_minor: 0 }, { kind: 'income', from_fund_id: null }, { created_at: serverTimestamp() }, { from_fund_id: id }, { extra: true }]) {
        await denied(updateDoc(movementRef(movementId), patch));
      }
      const first = (await owner.store.exportSnapshot()).movements.find((m) => m.id === movementId)!;
      const changed = { ...transfer, amount_minor: 25000, note: '' };
      await owner.store.updateMovement(first, changed);
      await owner.store.updateMovement(first, changed);
      assert.deepEqual((await owner.store.exportSnapshot()).movements.find((m) => m.id === movementId), { ...first, ...changed });
      await assert.rejects(second.store.updateMovement(first, { ...transfer, amount_minor: 1 }), /altra sessione/);
      await assert.rejects(second.store.removeMovement(first), /altra sessione/);
      const rawMovement = { kind: 'income', amount_minor: 100, date: today, to_fund_id: id, from_fund_id: null, note: '', created_at: serverTimestamp() };
      for (const patch of [{ kind: 'gift' }, { amount_minor: 0 }, { from_fund_id: id }, { kind: 'transfer', from_fund_id: id }, { to_fund_id: 'x' },
        { date: '2099-01-01' }, { note: ' x' }, { extra: true }]) {
        await denied(setDoc(movementRef(randomUUID()), { ...rawMovement, ...patch }));
      }
      // Expenses: fund_id optional (absent = no fund), uuid when present; worst case 8 prices + 1000 statuses + fund_id fits the Rules budget.
      const { expense_id: _e, status_changes: _s, fund_id: _f, list_id: _l, list_items: _li, ...base } = expense();
      const valid = { ...base, created_at: serverTimestamp(), updated_at: serverTimestamp(), revision: 1 };
      await denied(setDoc(ref(randomUUID()), { ...valid, fund_id: 'x' }));
      await denied(setDoc(ref(randomUUID()), { ...valid, fund_id: null }));
      const longest = longestStatuses(maxStatusChanges);
      await setDoc(ref(randomUUID()), { ...valid, recurrence: 'monthly', expense_date: '2026-01-05', fund_id: id, status_changes: longest,
        price_changes: Array.from({ length: 8 }, (_, i) => ({ index: i + 1, amount_minor: 100, once: false })) });
      const withFund = { ...expense(), fund_id: id };
      await owner.store.createExpense(withFund);
      assert.equal((await getDocFromServer(ref(withFund.expense_id))).data()!.fund_id, id);
      const orphan = expense();
      await owner.store.createExpense(orphan);
      assert.ok(!('fund_id' in (await getDocFromServer(ref(orphan.expense_id))).data()!), 'campo omesso senza fondo');
      // Explicit migration of expenses without a fund, on the revisions seen.
      const before = (await owner.store.exportSnapshot()).expenses.find((r) => r.id === orphan.expense_id)!;
      assert.equal(before.fund_id, null);
      assert.equal(await owner.store.assignFund([before], other), 1);
      await assert.rejects(owner.store.assignFund([before], id), /altra sessione/);
      const after = (await owner.store.exportSnapshot()).expenses.find((r) => r.id === orphan.expense_id)!;
      assert.deepEqual([after.fund_id, after.revision, after.amount_minor, after.created_at], [other, 2, before.amount_minor, before.created_at]);
      // Back to "no fund" from the editor: the stored field is removed.
      const { id: _i, created_at: _c, revision: _r, updated_at: _u, ...afterData } = after;
      await owner.store.updateExpense(after, { ...afterData, fund_id: null });
      assert.ok(!('fund_id' in (await getDocFromServer(ref(orphan.expense_id))).data()!));
      // Backup v3 round trip of funds and movements, then a merge of the same file skips everything.
      const snapshot = await owner.store.exportSnapshot();
      const file = parseBackup(JSON.parse(makeBackup(snapshot)));
      assert.ok(file.funds.some((f) => f.id === id) && file.movements.some((m) => m.id === movementId));
      const preview = await owner.store.previewImport(file);
      assert.deepEqual([preview.merge.addFunds.length, preview.merge.addMovements.length, preview.merge.conflicts.length], [0, 0, 0]);
      const imported = { ...data, name: `Importato ${suffix}` };
      const importedFund = { ...imported, id: randomUUID(), created_at: '2026-01-02T00:00:00.000Z' };
      const importedMovement = { id: randomUUID(), kind: 'income' as const, amount_minor: 700, date: today, to_fund_id: importedFund.id, from_fund_id: null, note: '', created_at: '2026-01-03T00:00:00.000Z' };
      await owner.store.importRecords([], [], 'merge', [importedFund], [importedMovement]);
      await owner.store.importRecords([], [], 'merge', [importedFund], [importedMovement]);
      const final = await owner.store.exportSnapshot();
      assert.equal(final.funds.find((f) => f.id === importedFund.id)?.created_at, importedFund.created_at);
      assert.equal(final.movements.filter((m) => m.id === importedMovement.id).length, 1);
      await owner.store.removeMovement(final.movements.find((m) => m.id === movementId)!);
      assert.equal((await getDocFromServer(movementRef(movementId))).exists(), false);
      // A fund in use goes with its incomes, or nothing does; its expenses, a shared one too, take another fund afterwards.
      const spent = { ...expense(), fund_id: importedFund.id };
      await owner.store.createExpense(spent);
      const group = { name: 'Casa', self_id: randomUUID(), people: [{ id: randomUUID(), name: 'Marco' }] };
      const [groupId, sharedId] = [randomUUID(), randomUUID()];
      await owner.store.saveSharedGroup(groupId, group);
      await owner.store.saveSharedEntry(sharedId, { group_id: groupId, kind: 'expense', amount_minor: 1000, date: today, description: 'Cena', payer_id: group.self_id,
        shares: [{ person_id: group.self_id, amount_minor: 500 }, { person_id: group.people[0]!.id, amount_minor: 500 }], category_id: null, fund_id: importedFund.id });
      const used = await owner.store.exportSnapshot();
      const gone = used.funds.find((f) => f.id === importedFund.id)!, income = used.movements.find((m) => m.id === importedMovement.id)!;
      await assert.rejects(owner.store.removeFund(gone, [{ ...income, amount_minor: 1 }]), /altra sessione/);
      assert.ok((await owner.store.exportSnapshot()).funds.some((f) => f.id === gone.id));
      await owner.store.removeFund(gone, [income]);
      const left = await owner.store.exportSnapshot();
      assert.ok(!left.funds.some((f) => f.id === gone.id) && !left.movements.some((m) => m.id === income.id));
      assert.equal(await owner.store.assignFund(left.expenses.filter((e) => e.fund_id === gone.id), other, left.shared.entries.filter((e) => e.fund_id === gone.id)), 2);
      const moved = await owner.store.exportSnapshot();
      const [one, two] = [moved.expenses.find((e) => e.id === spent.expense_id)!, moved.shared.entries.find((e) => e.id === sharedId)!];
      assert.deepEqual([one.fund_id, one.revision, two.fund_id, two.revision, two.amount_minor], [other, 2, other, 2, 1000]);
      await owner.store.removeSharedGroup(moved.shared.groups.find((g) => g.id === groupId)!);
    });
    await t.test('prodotti: rinomina offline e spunta da due client sulla stessa copia', async () => {
      const id = randomUUID();
      owner.store.createList(id, { name: 'Spesa tra due client', category_id: null }, [{ name: 'Pane', position: 0 }]);
      await waitForPendingWrites(owner.db);
      const listOf = async () => (await owner.store.exportSnapshot()).lists.find((list) => list.id === id)!;
      const list = await listOf();
      const observed = { ...list.items[0]!, list_id: id };
      const observedBySecond = (await second.store.exportSnapshot()).lists.find((list) => list.id === id)!;
      await disableNetwork(second.db);
      try {
        second.store.updateListItem({ ...observedBySecond.items[0]!, list_id: id }, { name: ' Pane  integrale ' });
        owner.store.updateListItem(observed, { checked: true });
        await waitForPendingWrites(owner.db);
      } finally { await enableNetwork(second.db); }
      await waitForPendingWrites(second.db);
      assert.deepEqual((await listOf()).items, [{ ...list.items[0]!, name: 'Pane integrale', checked: true }]);

      owner.store.updateListItem(observed, { checked: false });
      await waitForPendingWrites(owner.db);
      assert.deepEqual((await listOf()).items, [{ ...list.items[0]!, name: 'Pane integrale', checked: false }]);
      const cleanup = writeBatch(owner.db);
      cleanup.delete(doc(owner.db, 'users', uid, 'listItems', observed.id));
      cleanup.delete(doc(owner.db, 'users', uid, 'lists', id));
      await cleanup.commit();
    });
    await t.test('liste: due client conservano modifiche a campi diversi, anche dopo una modifica offline', async () => {
      const id = randomUUID();
      const [category_id, nextCategory, fund_id] = [randomUUID(), randomUUID(), randomUUID()];
      owner.store.createList(id, { name: 'Due client', category_id, fund_id: null, unchecked: 'include' });
      await deadline(waitForPendingWrites(owner.db));
      const saved = async () => (await owner.store.exportSnapshot()).lists.find((list) => list.id === id)!;
      const original = await saved();
      const observed = { ...original, updated_at: original.created_at };
      const form = { name: 'Due client', category_id, fund_id: null, unchecked: 'include' as const };
      await disableNetwork(second.db);
      try {
        second.store.updateList(observed, { ...form, name: 'Rinominata', unchecked: 'move' });
        owner.store.updateList(observed, { ...form, category_id: nextCategory, fund_id });
        await deadline(waitForPendingWrites(owner.db));
      } finally { await enableNetwork(second.db); }
      await deadline(waitForPendingWrites(second.db));
      assert.deepEqual(await saved(), { ...original, name: 'Rinominata', category_id: nextCategory, fund_id, unchecked: 'move' });
      await deleteDoc(doc(owner.db, 'users', uid, 'lists', id));
    });
    await t.test('liste: modifiche offline tardive non cambiano una lista registrata', async () => {
      const id = randomUUID();
      const errors: unknown[] = [];
      const stop = second.store.onQueuedWriteError((reason) => errors.push(reason));
      owner.store.createList(id, { name: 'Registrata altrove', category_id: null }, [{ name: 'Pane', position: 0 }]);
      await deadline(waitForPendingWrites(owner.db));
      const saved = async () => (await owner.store.exportSnapshot()).lists.find((list) => list.id === id)!;
      const original = await saved();
      const observed = { ...original, updated_at: original.created_at };
      const bread = { ...original.items[0]!, list_id: id };
      const { expense_id, ...data } = expense();
      let registered;
      await disableNetwork(second.db);
      try {
        second.store.updateListItem(bread, { checked: true });
        second.store.addListItem(id, 'Uova', 1);
        second.store.updateList(observed, { total_minor: 999 });
        second.store.removeListItem(bread);
        await owner.store.registerList(observed, expense_id, { ...data, list_id: id, list_items: ['Pane'] }, bread.id);
        registered = await saved();
      } finally { await enableNetwork(second.db); }
      await deadline(waitForPendingWrites(second.db));
      assert.deepEqual(await saved(), registered);
      for (let i = 0; i < 100 && errors.length < 4; i++) await new Promise((resolve) => setTimeout(resolve, 50));
      stop();
      assert.equal(errors.length, 4);
      for (const reason of errors) assert.match(String(reason), /registrata o eliminata/);
      owner.store.removeList(observed, [bread]);
      await deadline(waitForPendingWrites(owner.db));
      await deleteDoc(ref(expense_id));
    });
    await t.test('liste: eliminazione con prodotti aggiunti altrove, nessun orfano e ripristino possibile', async () => {
      const id = randomUUID();
      const children = async () => (await getDocsFromServer(query(collection(owner.db, 'users', uid, 'listItems'), where('list_id', '==', id)))).size;
      owner.store.createList(id, { name: 'Eliminata altrove', category_id: null }, [{ name: 'Pane', position: 0 }]);
      await deadline(waitForPendingWrites(owner.db));
      const saved = async () => (await owner.store.exportSnapshot()).lists.find((list) => list.id === id);
      const original = (await saved())!;
      await disableNetwork(second.db);
      let complete;
      try {
        second.store.removeList({ ...original, updated_at: original.created_at }, original.items.map((item) => ({ ...item, list_id: id })));
        owner.store.addListItem(id, 'Latte', 1);
        await deadline(waitForPendingWrites(owner.db));
        complete = (await saved())!;
      } finally { await enableNetwork(second.db); }
      await deadline(waitForPendingWrites(second.db));
      for (let i = 0; i < 100 && await children() > 0; i++) await new Promise((resolve) => setTimeout(resolve, 50));
      assert.equal(await children(), 0);
      // Leftovers of earlier versions: a merge restores the list exactly as in the file.
      const leftover = { list_id: id, checked: false, position: 1 };
      await setDoc(doc(owner.db, 'users', uid, 'listItems', complete.items[1]!.id), { ...leftover, name: 'Latte vecchio' });
      await setDoc(doc(owner.db, 'users', uid, 'listItems', randomUUID()), { ...leftover, name: 'Altro' });
      await owner.store.importRecords([], [], 'merge', [], [], [complete]);
      assert.deepEqual(await saved(), complete);
      const restored = (await saved())!;
      owner.store.removeList({ ...restored, updated_at: restored.created_at }, restored.items.map((item) => ({ ...item, list_id: id })));
      await deadline(waitForPendingWrites(owner.db));
    });
    await t.test('liste: regole, prodotti in scrittura diretta, registrazione unica, modifica e archiviazione dopo eliminazione', async () => {
      const listRef = (id: string) => doc(owner.db, 'users', uid, 'lists', id);
      const itemRef = (id: string) => doc(owner.db, 'users', uid, 'listItems', id);
      const listId = randomUUID();
      owner.store.createList(listId, { name: `Spesa ${suffix}`, category_id: null }, [{ name: 'Pane', position: 0 }, { name: 'Latte', position: 1 }]);
      await waitForPendingWrites(owner.db);
      const itemsOf = async () => (await owner.store.exportSnapshot()).lists.find((l) => l.id === listId)!;
      const created = await itemsOf();
      assert.deepEqual(created.items.map((i) => [i.name, i.checked]), [['Pane', false], ['Latte', false]]);
      // Ticking, adding, renaming and removing are plain writes (queued by the SDK, no revision).
      const bread = { ...created.items[0]!, list_id: listId };
      const milk = { ...created.items[1]!, list_id: listId };
      owner.store.updateListItem(bread, { checked: true });
      owner.store.addListItem(listId, 'Uova', 2);
      owner.store.updateListItem(milk, { name: 'Latte intero' });
      await waitForPendingWrites(owner.db);
      const edited = await itemsOf();
      assert.deepEqual(edited.items.map((i) => [i.name, i.checked]), [['Pane', true], ['Latte intero', false], ['Uova', false]]);
      // Isolation and Rules on lists and items.
      await denied(getDocsFromServer(collection(intruder.db, 'users', uid, 'lists')));
      await denied(getDocsFromServer(collection(intruder.db, 'users', uid, 'listItems')));
      await denied(setDoc(doc(intruder.db, 'users', uid, 'listItems', randomUUID()), { list_id: listId, name: 'x', checked: false, position: 0 }));
      const rawList = { name: 'Lista', category_id: null, total_minor: null, expense_id: null, created_at: serverTimestamp(), updated_at: serverTimestamp() };
      for (const patch of [{ name: '' }, { name: ' x' }, { name: 'x'.repeat(41) }, { total_minor: 0 }, { total_minor: 1.5 }, { total_minor: 100000000000 },
        { expense_id: 'x' }, { category_id: 'x' }, { fund_id: 'x' }, { unchecked: 'all' }, { unchecked: 'leave' }, { unchecked: null }, { unchecked: 1 }, { total_mode: 'invalid' }, { extra: true }, { updated_at: Timestamp.fromMillis(1) }]) {
        await denied(setDoc(listRef(randomUUID()), { ...rawList, ...patch }));
      }
      for (const unchecked of ['include', 'move']) await setDoc(listRef(randomUUID()), { ...rawList, unchecked });
      await denied(setDoc(listRef('not-a-uuid'), rawList));
      await denied(updateDoc(listRef(listId), { created_at: Timestamp.fromMillis(1), updated_at: serverTimestamp() }));
      const rawItem = { list_id: listId, name: 'Mele', checked: false, position: 3 };
      for (const patch of [{ name: '' }, { name: 'a\nb' }, { name: 'x'.repeat(61) }, { checked: 'yes' }, { position: -1 }, { position: 1.5 }, { list_id: 'x' }, { price_minor: -1 }, { price_minor: 1.5 }, { extra: 1 }]) {
        await denied(setDoc(itemRef(randomUUID()), { ...rawItem, ...patch }));
      }
      await denied(updateDoc(itemRef(bread.id), { list_id: randomUUID() }));
      // A full list (500 products) is created and deleted in one batch of 501 writes: no limit of writes per commit.
      const bigId = randomUUID();
      owner.store.createList(bigId, { name: `Grande ${suffix}`, category_id: null }, Array.from({ length: listPolicy.maxItems }, (_, i) => ({ name: `Prodotto ${i}`, position: i })));
      await waitForPendingWrites(owner.db);
      const big = (await owner.store.exportSnapshot()).lists.find((l) => l.id === bigId)!;
      assert.equal(big.items.length, listPolicy.maxItems);
      const bigItems = (await getDocsFromServer(query(collection(owner.db, 'users', uid, 'listItems'), where('list_id', '==', bigId)))).docs
        .map((d) => ({ ...d.data(), id: d.id }) as never);
      assert.equal((bigItems as unknown[]).length, listPolicy.maxItems);
      owner.store.removeList(big as never, bigItems);
      await waitForPendingWrites(owner.db);
      assert.equal((await getDocFromServer(listRef(bigId))).exists(), false);
      assert.equal((await getDocsFromServer(query(collection(owner.db, 'users', uid, 'listItems'), where('list_id', '==', bigId)))).size, 0);
      // Expenses: list_id + list_items both or neither, one-off only, names joined by '\n' without empty names.
      const { expense_id: _e, status_changes: _s, fund_id: _f, list_id: _l, list_items: _li, ...base } = expense();
      const valid = { ...base, created_at: serverTimestamp(), updated_at: serverTimestamp(), revision: 1 };
      await setDoc(ref(randomUUID()), { ...valid, list_id: randomUUID(), list_items: 'Pane\nLatte' });
      // 500 names of 60 characters (100 products until 22 November): exactly the 30499 characters allowed.
      const longestNames = Array.from({ length: listPolicy.maxItems }, (_, i) => `${String(i).padStart(3, '0')}${'x'.repeat(57)}`).join('\n');
      assert.equal(longestNames.length, 30499);
      const fullListExpense = randomUUID();
      await setDoc(ref(fullListExpense), { ...valid, list_id: randomUUID(), list_items: longestNames });
      await deleteDoc(ref(fullListExpense));
      await setDoc(ref(randomUUID()), { ...valid, list_id: randomUUID(), list_items: '' });
      for (const patch of [{ list_id: randomUUID() }, { list_items: 'Pane' }, { list_id: 'x', list_items: 'Pane' }, { list_id: null, list_items: '' },
        { list_id: randomUUID(), list_items: ['Pane'] }, { list_id: randomUUID(), list_items: '\nPane' }, { list_id: randomUUID(), list_items: 'Pane\n' },
        { list_id: randomUUID(), list_items: 'Pane\n\nLatte' }, { list_id: randomUUID(), list_items: 'Pane\tx' }, { list_id: randomUUID(), list_items: 'x'.repeat(30500) },
        { list_id: randomUUID(), list_items: 'Pane', recurrence: 'monthly' }]) {
        await denied(setDoc(ref(randomUUID()), { ...valid, ...patch }));
      }
      // Registration: one transaction creates the expense and archives the list; repeating it is harmless; a second one is refused.
      const synced = { id: listId, name: created.name, category_id: null, total_minor: null, expense_id: null, created_at: created.created_at, updated_at: created.created_at };
      const fundId = randomUUID();
      owner.store.updateList(synced, { fund_id: fundId });
      await waitForPendingWrites(owner.db);
      const expenseId = randomUUID();
      const { expense_id: _x, ...one } = expense();
      const data = { ...one, amount_minor: 3250, description: created.name, fund_id: fundId, list_id: listId, list_items: ['Pane'] };
      await assert.rejects(owner.store.registerList(synced, expenseId, data, randomUUID()), /lista è vuota/);
      await owner.store.registerList(synced, expenseId, data, bread.id);
      await owner.store.registerList(synced, expenseId, data, bread.id);
      await assert.rejects(owner.store.registerList(synced, randomUUID(), data, bread.id), /già stata registrata/);
      await assert.rejects(owner.store.registerList(synced, expenseId, { ...data, amount_minor: 1 }, bread.id), /altra sessione/);
      await assert.rejects(owner.store.registerList(synced, randomUUID(), { ...data, recurrence: 'monthly' }, bread.id), /non valida/);
      const pricedId = randomUUID();
      owner.store.createList(pricedId, { name: 'Lista automatica', category_id: null, total_mode: 'automatic', unchecked: 'include' },
        [{ name: 'Pane', position: 0, price_minor: 125 }, { name: 'Latte', position: 1 }]);
      await waitForPendingWrites(owner.db);
      const priced = (await owner.store.exportSnapshot()).lists.find((l) => l.id === pricedId)!;
      const pricedList = { ...priced, updated_at: priced.created_at };
      const pricedExpenseId = randomUUID();
      const pricedData = { ...data, list_id: pricedId, list_items: ['Pane', 'Latte'], amount_minor: 250 };
      await assert.rejects(owner.store.registerList(pricedList, pricedExpenseId, pricedData, priced.items[0]!.id), /prezzi o i prodotti/);
      owner.store.updateListItem({ ...priced.items[1]!, list_id: pricedId }, { price_minor: 125 });
      await waitForPendingWrites(owner.db);
      await owner.store.registerList(pricedList, pricedExpenseId, pricedData, priced.items[0]!.id);
      await owner.store.registerList(pricedList, pricedExpenseId, pricedData, priced.items[0]!.id);
      const pricedArchive = (await owner.store.exportSnapshot()).lists.find((l) => l.id === pricedId)!;
      assert.deepEqual([pricedArchive.total_mode, pricedArchive.total_minor, pricedArchive.items[1]?.price_minor], ['automatic', 250, 125]);
      let snapshot = await owner.store.exportSnapshot();
      assert.equal(snapshot.expenses.filter((e) => e.list_id === listId).length, 1);
      const archived = snapshot.lists.find((l) => l.id === listId)!;
      assert.deepEqual([archived.expense_id, archived.total_minor], [expenseId, 3250]);
      assert.equal(archived.fund_id, fundId);
      assert.equal((await getDocFromServer(ref(expenseId))).data()!.list_items, 'Pane');
      // Editing the expense keeps the link and the products; an archived list refuses checklist edits from the app.
      const saved = snapshot.expenses.find((e) => e.id === expenseId)!;
      await owner.store.updateExpense(saved, { ...dataOf(saved), amount_minor: 3300 });
      assert.equal((await getDocFromServer(ref(expenseId))).data()!.list_items, 'Pane');
      assert.throws(() => owner.store.updateList({ ...synced, expense_id: expenseId }, { name: 'x' }), /non valida/);
      // Backup v4 round trip: the same file merges as identical, nothing added.
      const file = parseBackup(JSON.parse(makeBackup(await owner.store.exportSnapshot())));
      assert.ok(file.lists.some((l) => l.id === listId && l.items.length === 3 && l.fund_id === fundId));
      const preview = await owner.store.previewImport(file);
      assert.deepEqual([preview.merge.addLists.length, preview.merge.conflicts.length], [0, 0]);
      // Deleting the expense preserves the archive link.
      snapshot = await owner.store.exportSnapshot();
      await owner.store.removeExpense(snapshot.expenses.find((e) => e.id === expenseId)!);
      assert.equal((await getDocFromServer(listRef(listId))).data()!.expense_id, expenseId);
      // Import of a new list with items: repeatable, one list and its items only.
      const imported = { id: randomUUID(), name: `Importata ${suffix}`, category_id: null, total_minor: 1200, expense_id: null, created_at: '2026-01-02T00:00:00.000Z',
        items: [{ id: randomUUID(), name: 'Sale', checked: true, position: 0 }] };
      await owner.store.importRecords([], [], 'merge', [], [], [imported]);
      await owner.store.importRecords([], [], 'merge', [], [], [imported]);
      const after = await owner.store.exportSnapshot();
      assert.equal(after.lists.filter((l) => l.id === imported.id).length, 1);
      assert.deepEqual(after.lists.find((l) => l.id === imported.id)!.items.map((i) => i.name), ['Sale']);
      // Deleting a list removes its items too.
      const doomed = after.lists.find((l) => l.id === listId)!;
      owner.store.removeList({ ...doomed, updated_at: doomed.created_at }, doomed.items.map((i) => ({ ...i, list_id: listId })));
      await waitForPendingWrites(owner.db);
      const final = await owner.store.exportSnapshot();
      assert.equal(final.lists.some((l) => l.id === listId), false);
      assert.equal((await getDocsFromServer(collection(owner.db, 'users', uid, 'listItems'))).docs.some((d) => d.data().list_id === listId), false);
    });
    await t.test('esercenti: regole, ID dal nome, creazione con la spesa, un solo esercente per grafia, modifica, rimozione, isolamento', async () => {
      const merchantRef = (id: string) => doc(owner.db, 'users', uid, 'merchants', id);
      const name = `Amazon ${suffix}`;
      const id = `m-amazon ${suffix}`;
      // Rules: only the name, the ID must be the key of the name, no extra fields, no padding or tabs, at most 60 characters.
      for (const [badId, data] of [[id, { name: `Ebay ${suffix}` }], [id, { name, extra: 1 }], [id, { name: ` ${name}` }], [id, {}],
        [`m-${'a'.repeat(61)}`, { name: 'a'.repeat(61) }], [`m-a\tb`, { name: 'A\tb' }], [`m-a  b`, { name: 'A  b' }]] as const) {
        await denied(setDoc(merchantRef(badId), data));
      }
      // Other accounts can neither read nor write them.
      await denied(getDocsFromServer(collection(intruder.db, 'users', uid, 'merchants')));
      await denied(setDoc(doc(intruder.db, 'users', uid, 'merchants', id), { name }));
      await denied(getDocsFromServer(collection(anonymous.db, 'users', uid, 'merchants')));
      // Expense: merchant_id optional, only in the shape of a merchant ID.
      const { expense_id: rawId, ...raw } = expense();
      const { fund_id: _f, list_id: _l, list_items: _i, status_changes: _s, ...plain } = raw;
      void rawId;
      for (const merchant_id of ['', 'amazon', 'm-', 'm-a/b', 42, null]) {
        await denied(setDoc(ref(randomUUID()), { ...plain, merchant_id, created_at: serverTimestamp(), updated_at: serverTimestamp(), revision: 1 }));
      }
      // First use: merchant and expense in one write; the other spellings reuse it (the form resolves them to the same ID).
      const first = { ...expense(), merchant_id: id };
      await owner.store.createExpense(first, { id, name });
      assert.deepEqual((await getDocFromServer(merchantRef(id))).data(), { name });
      assert.equal((await getDocFromServer(ref(first.expense_id))).data()!.merchant_id, id);
      const again = { ...expense(), merchant_id: id };
      await owner.store.createExpense(again);
      // Without merchant: the stored document has no field, exactly as before.
      const plainRequest = expense();
      await owner.store.createExpense(plainRequest);
      assert.ok(!('merchant_id' in (await getDocFromServer(ref(plainRequest.expense_id))).data()!));
      const snapshot = await second.store.exportSnapshot();
      assert.deepEqual(snapshot.merchants.filter((m) => m.id === id), [{ id, name }]);
      assert.equal(snapshot.expenses.filter((e) => e.merchant_id === id).length, 2);
      // Listener of the second session.
      const seen = await deadline(new Promise<string[]>((resolve, reject) => {
        const stop = second.store.watchMerchants((s) => { if (s.records.some((m) => m.id === id)) { stop(); resolve(s.records.map((m) => m.id)); } }, reject);
      }));
      assert.ok(seen.includes(id));
      // Edit: another (new) merchant in the same transaction, then removed; the merchants stay.
      const saved = snapshot.expenses.find((e) => e.id === first.expense_id)!;
      const { expense_id: _e, merchant_id: _m, ...data } = first;
      const coopId = `m-coop ${suffix}`;
      await owner.store.updateExpense(saved, { ...data, merchant_id: coopId }, { id: coopId, name: `Coop ${suffix}` });
      assert.equal((await getDocFromServer(ref(first.expense_id))).data()!.merchant_id, coopId);
      assert.ok((await getDocFromServer(merchantRef(coopId))).exists());
      const changed = (await owner.store.exportSnapshot()).expenses.find((e) => e.id === first.expense_id)!;
      await owner.store.updateExpense(changed, data);
      assert.ok(!('merchant_id' in (await getDocFromServer(ref(first.expense_id))).data()!));
      // An existing merchant keeps its name when an edit sends it again.
      const removed = (await owner.store.exportSnapshot()).expenses.find((e) => e.id === first.expense_id)!;
      await owner.store.updateExpense(removed, { ...data, merchant_id: id }, { id, name: name.toUpperCase() });
      assert.equal((await getDocFromServer(merchantRef(id))).data()!.name, name);
      // Backup: merchants and references round-trip.
      const backup = parseBackup(JSON.parse(makeBackup(await owner.store.exportSnapshot())));
      assert.ok(backup.merchants!.some((m) => m.id === id && m.name === name));
      for (const e of (await owner.store.exportSnapshot()).expenses.filter((x) => ([first.expense_id, again.expense_id, plainRequest.expense_id] as string[]).includes(x.id))) await owner.store.removeExpense(e);
    });
    await t.test('esercenti: rinomina, unione e eliminazione dalla pagina Esercenti, spese aggiornate con le revisioni', async () => {
      const merchantRef = (id: string) => doc(owner.db, 'users', uid, 'merchants', id);
      const suffix = randomUUID().slice(0, 8);
      const typo = { id: `m-eselunga ${suffix}`, name: `Eselunga ${suffix}` }, right = { id: `m-esselunga ${suffix}`, name: `Esselunga ${suffix}` };
      const a = { ...expense(), merchant_id: typo.id }, b = { ...expense(), merchant_id: typo.id }, c = { ...expense(), merchant_id: right.id };
      await owner.store.createExpense(a, typo);
      await owner.store.createExpense(b);
      await owner.store.createExpense(c, right);
      const revisionOf = async (id: string) => (await getDocFromServer(ref(id))).data()!.revision as number;
      // Same key: only the name.
      assert.equal(await owner.store.renameMerchant(typo, `eselunga ${suffix}`), 0);
      assert.equal((await getDocFromServer(merchantRef(typo.id))).data()!.name, `eselunga ${suffix}`);
      // Into an existing merchant: the expenses move with a new revision, the old document goes.
      const before = await revisionOf(a.expense_id);
      assert.equal(await owner.store.renameMerchant(typo, `ESSELUNGA ${suffix}`), 2);
      assert.equal((await getDocFromServer(ref(a.expense_id))).data()!.merchant_id, right.id);
      assert.equal(await revisionOf(a.expense_id), before + 1);
      assert.ok(!(await getDocFromServer(merchantRef(typo.id))).exists());
      assert.equal((await getDocFromServer(merchantRef(right.id))).data()!.name, `ESSELUNGA ${suffix}`);
      // Removal: off every expense (field removed), expenses kept, document deleted.
      assert.equal(await owner.store.removeMerchant({ id: right.id, name: `ESSELUNGA ${suffix}` }), 3);
      for (const id of [a.expense_id, b.expense_id, c.expense_id]) assert.ok(!('merchant_id' in (await getDocFromServer(ref(id))).data()!));
      assert.ok(!(await getDocFromServer(merchantRef(right.id))).exists());
      // Another account cannot touch them.
      await denied(deleteDoc(doc(intruder.db, 'users', uid, 'merchants', right.id)));
      for (const e of (await owner.store.exportSnapshot()).expenses.filter((x) => ([a.expense_id, b.expense_id, c.expense_id] as string[]).includes(x.id))) await owner.store.removeExpense(e);
    });
    await t.test('esercenti: creazione dalla pagina, nome già presente rifiutato senza riscriverlo', async () => {
      const name = `Nuovo ${randomUUID().slice(0, 8)}`, id = `m-${name.toLowerCase()}`;
      const created = doc(owner.db, 'users', uid, 'merchants', id);
      await owner.store.createMerchant(name);
      assert.equal((await getDocFromServer(created)).data()!.name, name);
      await assert.rejects(owner.store.createMerchant(name.toUpperCase()), /Esiste già un esercente/);
      assert.equal((await getDocFromServer(created)).data()!.name, name);
      assert.equal(await owner.store.removeMerchant({ id, name }), 0);
    });
    await t.test('template: due client conservano variazioni di campi distinti anche dopo una modifica offline', async () => {
      const id = randomUUID();
      const ref = doc(owner.db, 'users', uid, 'templates', id);
      // Legacy document: both clients observe an absent merchant before either edits it.
      const original = { description: 'Spesa', amount_minor: 4500, date: '2026-11-10', category_id: randomUUID(), fund_id: null };
      await setDoc(ref, { ...original, created_at: serverTimestamp(), updated_at: serverTimestamp() });
      const [first, stale] = await Promise.all([owner, second].map(async ({ store }) =>
        (await store.exportSnapshot()).templates.find((template) => template.id === id)));
      assert.ok(first && stale);
      assert.equal(stale.merchant, null);
      const fundId = randomUUID();
      await disableNetwork(second.db);
      try {
        second.store.saveTemplate(id, { ...stale, amount_minor: 5000, description: 'Spesa settimanale' }, stale);
        owner.store.saveTemplate(id, { ...first, merchant: 'Conad', fund_id: fundId }, first);
        await deadline(waitForPendingWrites(owner.db));
        const current = (await getDocFromServer(ref)).data()!;
        assert.deepEqual([current.description, current.merchant], ['Spesa', 'Conad']);
      } finally { await enableNetwork(second.db); }
      await deadline(waitForPendingWrites(second.db));
      const merged = (await owner.store.exportSnapshot()).templates.find((template) => template.id === id)!;
      assert.deepEqual(merged, { ...first, amount_minor: 5000, description: 'Spesa settimanale', merchant: 'Conad', fund_id: fundId, updated_at: merged.updated_at });
      second.store.saveTemplate(id, stale, stale);
      await deadline(waitForPendingWrites(second.db));
      assert.deepEqual((await owner.store.exportSnapshot()).templates.find((template) => template.id === id), merged);

      owner.store.saveTemplate(id, { ...merged, merchant: null, fund_id: null }, merged);
      await deadline(waitForPendingWrites(owner.db));
      const raw = (await getDocFromServer(ref)).data()!;
      assert.deepEqual([raw.description, raw.amount_minor, raw.merchant, raw.fund_id], ['Spesa settimanale', 5000, null, null]);
      await deleteDoc(ref);
    });
    await t.test('template: regole, scritture dirette con esercente, documento senza esercente, modifica che conserva la creazione, eliminazione e backup', async () => {
      const templateRef = (id: string) => doc(owner.db, 'users', uid, 'templates', id);
      const category_id = randomUUID();
      const data = { description: `Caffè ${suffix}`, amount_minor: null, date: '2026-11-10', category_id, fund_id: null, merchant: null };
      const id = randomUUID();
      owner.store.saveTemplate(id, data);
      await waitForPendingWrites(owner.db);
      const created = (await owner.store.exportSnapshot()).templates.find((x) => x.id === id)!;
      assert.deepEqual([created.description, created.amount_minor, created.fund_id, created.merchant], [data.description, null, null, null]);
      owner.store.saveTemplate(id, { ...data, amount_minor: 180, description: `Colazione ${suffix}`, merchant: 'Bar Roma' }, created);
      await waitForPendingWrites(owner.db);
      const edited = (await owner.store.exportSnapshot()).templates.find((x) => x.id === id)!;
      assert.deepEqual([edited.amount_minor, edited.merchant, edited.created_at], [180, 'Bar Roma', created.created_at]);
      // A document written without `merchant` is accepted and read as no merchant. Setting a name adds the field.
      const oldId = randomUUID();
      const { merchant: _none, ...oldShape } = data;
      await setDoc(templateRef(oldId), { ...oldShape, description: `Vecchio ${suffix}`, created_at: serverTimestamp(), updated_at: serverTimestamp() });
      const old = (await owner.store.exportSnapshot()).templates.find((x) => x.id === oldId)!;
      assert.equal(old.merchant, null);
      owner.store.saveTemplate(oldId, { ...old, merchant: 'Conad' }, old);
      await waitForPendingWrites(owner.db);
      assert.equal((await getDocFromServer(templateRef(oldId))).data()?.merchant, 'Conad');
      // Isolation and Rules.
      await denied(getDocsFromServer(collection(intruder.db, 'users', uid, 'templates')));
      await denied(setDoc(doc(intruder.db, 'users', uid, 'templates', randomUUID()), { ...data, created_at: serverTimestamp(), updated_at: serverTimestamp() }));
      const raw = { ...data, created_at: serverTimestamp(), updated_at: serverTimestamp() };
      for (const patch of [{ description: '' }, { description: ' x' }, { description: 'x'.repeat(101) }, { amount_minor: 0 }, { amount_minor: 1.5 }, { amount_minor: 100000000000 },
        { date: '2026-02-30' }, { date: '1999-12-31' }, { date: '2100-01-01' }, { date: 'ieri' }, { category_id: 'x' }, { category_id: null }, { fund_id: 'x' },
        { merchant: '' }, { merchant: ' Bar' }, { merchant: 'Bar  Roma' }, { merchant: 'x'.repeat(61) }, { merchant: 5 },
        { extra: true }, { updated_at: Timestamp.fromMillis(1) }]) {
        await denied(setDoc(templateRef(randomUUID()), { ...raw, ...patch }));
      }
      await denied(setDoc(templateRef('not-a-uuid'), raw));
      await denied(updateDoc(templateRef(id), { created_at: Timestamp.fromMillis(1), updated_at: serverTimestamp() }));
      // Backup: included, restored identically and repeatable; a replace brings the archive back to the file.
      const file = makeBackup(await owner.store.exportSnapshot());
      assert.ok(JSON.parse(file).templates.some((x: { id: string; merchant?: string }) => x.id === id && x.merchant === 'Bar Roma'));
      const restored = parseBackup(JSON.parse(file));
      const again = () => owner.store.importRecords(restored.expenses, restored.categories, 'merge', restored.funds, restored.movements, restored.lists, restored.budget, restored.merchants, restored.templates);
      await again();
      owner.store.removeTemplate(edited);
      await waitForPendingWrites(owner.db);
      assert.equal((await owner.store.exportSnapshot()).templates.some((x) => x.id === id), false);
      await again();
      const back = (await owner.store.exportSnapshot()).templates.find((x) => x.id === id)!;
      assert.deepEqual([back.description, back.amount_minor, back.merchant, back.created_at], [edited.description, 180, 'Bar Roma', created.created_at]);
      owner.store.removeTemplate(back);
      owner.store.removeTemplate((await owner.store.exportSnapshot()).templates.find((x) => x.id === oldId)!);
      await waitForPendingWrites(owner.db);
    });
    await t.test('scontrini: salvati con la spesa, regole, immutabili, eliminati da soli o con la spesa, backup', async () => {
      const receiptRef = (id: string) => doc(owner.db, 'users', uid, 'receipts', id);
      const scanned = { merchant: `Conad ${suffix}`, total_minor: 2475, date: civilToday(), items: ['Latte', 'Pane'], discount_minor: 120, provider: 'gemini' as const };
      const merchant = newMerchant(scanned.merchant) as Merchant;
      const request = { ...expense(), category_id: randomUUID(), merchant_id: merchant.id };
      const entry = { id: request.expense_id, request, merchant, receipt: scanned };
      await owner.store.createQuickBatch([entry]);
      await owner.store.createQuickBatch([entry]);
      assert.equal((await owner.store.exportSnapshot()).merchants.filter((m) => m.id === merchant.id).length, 1);
      let snapshot = await second.store.exportSnapshot();
      const saved = snapshot.receipts.find((r) => r.id === request.expense_id)!;
      assert.deepEqual([saved.merchant, saved.items, saved.discount_minor, saved.provider], [scanned.merchant, ['Latte', 'Pane'], 120, 'gemini']);
      assert.equal((await getDocFromServer(receiptRef(request.expense_id))).data()?.items, 'Latte\nPane');
      // Isolation and Rules: shape, limits (500 products of 60 characters at the limit), never updated.
      await denied(getDocsFromServer(collection(intruder.db, 'users', uid, 'receipts')));
      const raw = { merchant: 'Coop', total_minor: 100, date: '2026-11-20', items: '', discount_minor: null, provider: 'claude', created_at: serverTimestamp() };
      await setDoc(receiptRef(randomUUID()), { ...raw, items: Array(500).fill('x'.repeat(60)).join('\n') });
      await setDoc(receiptRef(randomUUID()), { ...raw, provider: 'groq' });
      await setDoc(receiptRef(randomUUID()), { ...raw, merchant: null, total_minor: null, date: null });
      await denied(setDoc(doc(intruder.db, 'users', uid, 'receipts', randomUUID()), raw));
      for (const patch of [{ merchant: '' }, { merchant: ' Coop' }, { merchant: 'A  B' }, { merchant: 'x'.repeat(61) }, { total_minor: 0 }, { total_minor: 1.5 },
        { total_minor: 100000000000 }, { date: '2026-02-30' }, { date: '1999-12-31' }, { items: 'a\n' }, { items: '\na' }, { items: 'a\n\nb' }, { items: 'a\tb' },
        { items: 'x'.repeat(30500) }, { items: ['a'] }, { discount_minor: 0 }, { provider: 'compatible' }, { created_at: Timestamp.fromMillis(Date.now() + 3600000) },
        { extra: true }]) {
        await denied(setDoc(receiptRef(randomUUID()), { ...raw, ...patch }));
      }
      const { provider: _p, ...withoutProvider } = raw;
      await denied(setDoc(receiptRef(randomUUID()), withoutProvider));
      await denied(setDoc(receiptRef('not-a-uuid'), raw));
      await denied(updateDoc(receiptRef(request.expense_id), { merchant: 'Altro' }));
      // Backup: included and repeatable; removing the receipt keeps the expense; removing the expense takes its receipt.
      // The receipts written directly above have no expense: the backup leaves them out instead of failing.
      const restored = parseBackup(JSON.parse(makeBackup(await owner.store.exportSnapshot())));
      assert.deepEqual(restored.receipts?.map((r) => r.id), [request.expense_id]);
      const again = () => owner.store.importRecords(restored.expenses, restored.categories, 'merge', restored.funds, restored.movements, restored.lists,
        restored.budget, restored.merchants, restored.templates, restored.receipts);
      await again();
      owner.store.removeReceipt(saved);
      await waitForPendingWrites(owner.db);
      snapshot = await owner.store.exportSnapshot();
      assert.equal(snapshot.receipts.some((r) => r.id === request.expense_id), false);
      assert.ok(snapshot.expenses.some((e) => e.id === request.expense_id), 'la spesa resta');
      await again();
      assert.deepEqual((await owner.store.exportSnapshot()).receipts.find((r) => r.id === request.expense_id), saved);
      await owner.store.removeExpense((await owner.store.exportSnapshot()).expenses.find((e) => e.id === request.expense_id)!);
      assert.equal((await getDocFromServer(receiptRef(request.expense_id))).exists(), false);
      // The receipts written directly above have no expense: removed here so later tests see a consistent archive.
      for (const r of (await owner.store.exportSnapshot()).receipts) await deleteDoc(receiptRef(r.id));
    });
    await t.test('inserimento rapido: operazione mista atomica e idempotente', async () => {
      const store = owner.store;
      const group_id = randomUUID(), self_id = randomUUID(), person = randomUUID(), category_id = randomUUID();
      await store.saveSharedGroup(group_id, { name: 'Rapido', self_id, people: [{ id: person, name: 'Alex' }] });
      const request = { ...expense(), category_id, recurrence: 'monthly' as const };
      const shared = { kind: 'expense' as const, category_id, group_id, description: 'Cena', date: civilToday(), amount_minor: 504,
        fund_id: null, payer_id: self_id, shares: [self_id, person].map(person_id => ({ person_id, amount_minor: 252 })) };
      const entry = { id: randomUUID(), shared };
      const first = { id: request.expense_id, request };
      await assert.rejects(store.createQuickBatch([first, { ...entry, shared: { ...shared, amount_minor: 0 } }]));
      assert.ok(!(await store.exportSnapshot()).expenses.some(x => x.id === first.id));
      const other = { ...expense(), category_id };
      const batch = [first, entry, { id: other.expense_id, request: other }];
      await store.createQuickBatch(batch);
      await store.createQuickBatch(batch);
      await assert.rejects(store.createQuickBatch([entry, { ...first, request: { ...request, amount_minor: 999 } }]));
      const snapshot = await store.exportSnapshot();
      assert.equal(snapshot.expenses.find(x => x.id === first.id)?.recurrence, 'monthly');
      assert.equal(snapshot.expenses.find(x => x.id === other.expense_id)?.recurrence, null);
      assert.equal(snapshot.shared.entries.filter(x => x.id === entry.id).length, 1);
      await store.removeSharedGroup(snapshot.shared.groups.find(x => x.id === group_id)!);
      await store.removeExpense(snapshot.expenses.find(x => x.id === first.id)!);
      await store.removeExpense(snapshot.expenses.find(x => x.id === other.expense_id)!);
    });
    await t.test('chat AI: bozza, registrazione atomica, sola lettura, regole ed eliminazione', async () => {
      const chatRef = (id: string) => doc(owner.db, 'users', uid, 'chats', id);
      let seen: AiChat[] = [];
      const stop = second.store.watchChats((s) => { seen = s.records; }, () => {});
      const until = async (check: () => boolean) => deadline((async () => { while (!check()) await new Promise((r) => setTimeout(r, 20)); })());
      const id = randomUUID(), category_id = randomUUID();
      const request = { ...expense(), category_id };
      const row = { ...newDraft(), id: request.expense_id, kind: 'expense' as const, amount: '12.50', description: 'Caffè "doppio"', date: civilToday(), categoryId: category_id, groupId: '', payerId: '', foreign: '' };
      owner.store.saveChat(id, aiChatData(['caffè\n12,50'], [row], false), false);
      await waitForPendingWrites(owner.db);
      owner.store.saveChat(id, aiChatData(['caffè\n12,50', 'doppio'], [row], false), true);
      await waitForPendingWrites(owner.db);
      await until(() => seen.find((c) => c.id === id)?.messages.length === 2);
      assert.deepEqual(seen.find((c) => c.id === id)!.rows, [row]);
      const batch = [{ id: request.expense_id, request }];
      const chat = { id, data: aiChatData(['caffè\n12,50', 'doppio'], [row], true) };
      await assert.rejects(owner.store.createQuickBatch([{ id: request.expense_id, request: { ...request, amount_minor: 0 } }], chat));
      assert.equal((await getDocFromServer(chatRef(id))).get('registered'), false);
      await owner.store.createQuickBatch(batch, chat);
      await owner.store.createQuickBatch(batch, chat);
      assert.equal((await getDocFromServer(chatRef(id))).get('registered'), true);
      await denied(updateDoc(chatRef(id), { registered: false, updated_at: serverTimestamp() }));
      const created = (await owner.store.exportSnapshot()).expenses.filter((e) => e.id === request.expense_id);
      assert.equal(created.length, 1);
      await owner.store.removeExpense(created[0]!);
      await assert.rejects(owner.store.createQuickBatch(batch, chat), /già registrate/);
      // A chat never saved as a draft is registered with its entries too.
      const other = randomUUID(), again = { ...request, expense_id: randomUUID() };
      await owner.store.createQuickBatch([{ id: again.expense_id, request: again }], { id: other, data: aiChatData(['caffè'], [{ ...row, id: again.expense_id }], true) });
      assert.equal((await getDocFromServer(chatRef(other))).get('registered'), true);
      await owner.store.removeExpense((await owner.store.exportSnapshot()).expenses.find((e) => e.id === again.expense_id)!);
      // Rules: shape, limits, server times, owner only.
      const raw = { messages: '["a"]', rows: '[{}]', registered: false, created_at: serverTimestamp(), updated_at: serverTimestamp() };
      const largest = randomUUID();
      await setDoc(chatRef(largest), { ...raw, messages: `[${'x'.repeat(chatPolicy.maxJson - 2)}]`, rows: `[${'x'.repeat(chatPolicy.maxJson - 2)}]` });
      await denied(updateDoc(chatRef(largest), { created_at: serverTimestamp(), updated_at: serverTimestamp() }));
      for (const patch of [{ messages: ['a'] }, { messages: 'a' }, { messages: `[${'x'.repeat(chatPolicy.maxJson - 1)}]` }, { rows: '[]' }, { rows: `[${'x'.repeat(chatPolicy.maxJson - 1)}]` },
        { registered: 'no' }, { created_at: Timestamp.fromMillis(0) }, { updated_at: Timestamp.fromMillis(0) }, { extra: 1 }]) await denied(setDoc(chatRef(randomUUID()), { ...raw, ...patch }));
      await denied(setDoc(chatRef('not-a-uuid'), raw));
      await denied(setDoc(doc(intruder.db, 'users', uid, 'chats', randomUUID()), raw));
      owner.store.removeChats([id, other, largest]);
      await waitForPendingWrites(owner.db);
      assert.ok((await getDocsFromServer(collection(owner.db, 'users', uid, 'chats'))).empty);
      stop();
    });
    await t.test('spese condivise: regole, revisioni, conflitti, persone con spese, backup ed eliminazione del gruppo', async () => {
      const groupRef = (id: string) => doc(owner.db, 'users', uid, 'sharedGroups', id);
      const entryRef = (id: string) => doc(owner.db, 'users', uid, 'sharedEntries', id);
      const self = randomUUID(), marco = randomUUID(), id = randomUUID(), entryId = randomUUID();
      // The largest group the policy allows, with the longest names.
      const others = Array.from({ length: 8 }, (_, i) => ({ id: randomUUID(), name: `${i}${'é'.repeat(39)}` }));
      const data = { name: `Casa ${suffix}`, self_id: self, people: [{ id: marco, name: 'Marco: "B"' }, ...others] };
      await owner.store.saveSharedGroup(id, data);
      await owner.store.saveSharedGroup(id, data); // Repeated after an uncertain outcome: no second write.
      const groupOf = async () => (await owner.store.exportSnapshot()).shared.groups.find((g) => g.id === id)!;
      assert.equal((await getDocFromServer(groupRef(id))).data()?.revision, 1);
      assert.deepEqual((await groupOf()).people, data.people);
      const everybody = [self, marco, ...others.map((p) => p.id)];
      const entry = { group_id: id, kind: 'expense' as const, amount_minor: 99999999999, date: civilToday(), description: 'Affitto', payer_id: self,
        shares: everybody.map((person_id, i) => ({ person_id, amount_minor: i === 9 ? 9999999999 : 10000000000 })), category_id: randomUUID(), fund_id: randomUUID() };
      await owner.store.saveSharedEntry(entryId, { ...entry, merchant: 'é'.repeat(60) });
      const observed = async () => {
        const [g, e] = await Promise.all([getDocFromServer(groupRef(id)), getDocFromServer(entryRef(entryId))]);
        return { group: g.data()!, entry: e.data()! };
      };
      assert.equal((await observed()).entry.revision, 1);
      const listened = <T extends { id: string }>(watch: (next: (s: { records: readonly T[]; fromCache: boolean }) => void, error: (e: Error) => void) => () => void, wanted: string) =>
        deadline(new Promise<T>((resolve, reject) => { const stop = watch((s) => { const found = s.records.find((r) => r.id === wanted); if (found && !s.fromCache) { setTimeout(() => stop()); resolve(found); } }, reject); }));
      const stale = await listened(second.store.watchSharedEntries, entryId);
      const smaller = { ...entry, amount_minor: 3000, shares: [{ person_id: self, amount_minor: 1500 }, { person_id: marco, amount_minor: 1500 }] };
      await owner.store.saveSharedEntry(entryId, smaller, stale);
      await assert.rejects(second.store.saveSharedEntry(entryId, { ...entry, description: 'Altro' }, stale));
      assert.equal((await observed()).entry.description, 'Affitto');
      assert.ok(!('merchant' in (await observed()).entry), 'tolto con la modifica');
      // A person with expenses stays; one without can go.
      const group = await listened(owner.store.watchSharedGroups, id);
      await assert.rejects(owner.store.saveSharedGroup(id, { ...data, people: others }, group), /non si può togliere/);
      await owner.store.saveSharedGroup(id, { ...data, people: data.people.slice(0, 2) }, group);
      await assert.rejects(owner.store.saveSharedEntry(randomUUID(), { ...smaller, payer_id: others[5]!.id }), /non è più nel gruppo/);
      const back = randomUUID();
      await owner.store.saveSharedEntry(back, { ...smaller, kind: 'settlement', description: '', amount_minor: 500, payer_id: marco, shares: [{ person_id: self, amount_minor: 500 }], category_id: null });
      const named = (await owner.store.exportSnapshot()).shared.entries.find((e) => e.id === entryId)!;
      await owner.store.saveSharedEntry(entryId, { ...smaller, merchant: 'Da Mario' }, named);
      // An expense goes with its repayment in one write, or not at all.
      const [spent, repaid] = [randomUUID(), randomUUID()];
      await owner.store.saveSharedEntry(spent, smaller);
      await owner.store.saveSharedEntry(repaid, { ...smaller, kind: 'settlement', description: '', amount_minor: 1500, payer_id: marco, shares: [{ person_id: self, amount_minor: 1500 }], category_id: null });
      const pair = [await listened(owner.store.watchSharedEntries, spent), await listened(owner.store.watchSharedEntries, repaid)] as const;
      await assert.rejects(owner.store.removeSharedEntry(pair[0], [{ ...pair[1], revision: 9 }]));
      assert.ok((await getDocFromServer(entryRef(spent))).exists() && (await getDocFromServer(entryRef(repaid))).exists());
      await owner.store.removeSharedEntry(pair[0], [pair[1]]);
      assert.ok(!(await getDocFromServer(entryRef(spent))).exists() && !(await getDocFromServer(entryRef(repaid))).exists());
      // Rules: other accounts, shape, limits, revisions, fields that never change.
      const raw = { group_id: id, kind: 'expense', amount_minor: 100, date: civilToday(), description: 'Pane', payer_id: self, shares: `${self}:100`, category_id: null, fund_id: null,
        created_at: serverTimestamp(), updated_at: serverTimestamp(), revision: 1 };
      const good = randomUUID();
      await setDoc(entryRef(good), raw);
      await deleteDoc(entryRef(good));
      await denied(setDoc(doc(intruder.db, 'users', uid, 'sharedEntries', randomUUID()), raw));
      for (const patch of [{ amount_minor: 0 }, { amount_minor: 1.5 }, { amount_minor: 100000000000 }, { date: '2026-02-30' }, { description: '' }, { description: ' a' }, { description: 'x'.repeat(101) },
        { kind: 'altro' }, { kind: 'settlement', description: '', category_id: randomUUID() }, { payer_id: 'x' }, { shares: '' }, { shares: `${self}:0` }, { shares: `${self}:100;` }, { shares: [100] },
        { merchant: '' }, { merchant: ' Bar' }, { merchant: 'x'.repeat(61) }, { kind: 'settlement', description: '', merchant: 'Bar' },
        { fund_id: 'x' }, { revision: 2 }, { created_at: Timestamp.fromMillis(Date.now() + 3600000) }, { extra: true }]) await denied(setDoc(entryRef(randomUUID()), { ...raw, ...patch }));
      const rawGroup = { name: 'Amici', self_id: self, people: `${marco}:Marco`, created_at: serverTimestamp(), updated_at: serverTimestamp(), revision: 1 };
      await denied(setDoc(doc(intruder.db, 'users', uid, 'sharedGroups', randomUUID()), rawGroup));
      for (const patch of [{ name: '' }, { name: 'x'.repeat(41) }, { self_id: 'x' }, { people: '' }, { people: `${marco}:` }, { people: Array.from({ length: 10 }, () => `${randomUUID()}:A`).join('\n') }, { extra: true }])
        await denied(setDoc(groupRef(randomUUID()), { ...rawGroup, ...patch }));
      const now = await observed();
      await denied(updateDoc(groupRef(id), { self_id: marco, revision: now.group.revision + 1, updated_at: serverTimestamp() }));
      await denied(updateDoc(entryRef(entryId), { group_id: randomUUID(), revision: now.entry.revision + 1, updated_at: serverTimestamp() }));
      await denied(updateDoc(entryRef(entryId), { description: 'Senza revisione', updated_at: serverTimestamp() }));
      // Backup: complete, repeatable, restored after the group is deleted with its entries.
      const saved = async () => JSON.parse(makeBackup(await owner.store.exportSnapshot())).shared;
      const shared = await saved();
      assert.deepEqual([shared.groups.length, shared.entries.length], [1, 2]);
      const restored = parseBackup(JSON.parse(makeBackup(await owner.store.exportSnapshot())));
      const again = () => owner.store.importRecords(restored.expenses, restored.categories, 'merge', restored.funds, restored.movements, restored.lists,
        restored.budget, restored.merchants, restored.templates, restored.receipts, undefined, restored.shared);
      await again();
      assert.deepEqual(await saved(), shared);
      await owner.store.removeSharedGroup(await listened(owner.store.watchSharedGroups, id));
      assert.deepEqual((await owner.store.exportSnapshot()).shared, { groups: [], entries: [] });
      assert.equal((await getDocFromServer(entryRef(entryId))).exists(), false);
      await again();
      assert.deepEqual(await saved(), shared);
      await owner.store.removeSharedGroup(await listened(owner.store.watchSharedGroups, id));
    });
    await t.test('migrazione oltre il limite di accessi Rules: gruppi di categorie e spese ripetibili', async () => {
      const categories = Array.from({ length: 30 }, (_, i) => ({ id: randomUUID(), label: `Gruppo ${suffix} ${i}`, icon: null }));
      const records = Array.from({ length: 205 }, () => { const { expense_id, ...data } = expense(); return { ...data, id: expense_id, created_at: '2025-01-01T00:00:00.000Z' }; });
      // Exercise multiple category batches without a category-count limit.
      await replace(records, categories);
      await owner.store.importRecords(records, categories);
      const snapshot = await owner.store.exportSnapshot();
      assert.equal(snapshot.expenses.filter((r) => records.some((e) => e.id === r.id)).length, 205);
      assert.equal(snapshot.categories.filter((r) => categories.some((c) => c.id === r.id)).length, 30);
      const extra = Array.from({ length: 30 }, (_, i) => ({ id: randomUUID(), label: `Extra ${suffix} ${i}`, icon: null }));
      await owner.store.importRecords([], extra);
      await owner.store.importRecords([], extra);
      const id = randomUUID();
      await owner.store.saveCategory(id, `Creata oltre trenta ${suffix}`, null);
      const all = await owner.store.exportSnapshot();
      assert.equal(all.categories.length, 61);
      assert.ok(all.categories.some((c) => c.id === id));
      assert.equal(parseBackup(JSON.parse(makeBackup(all))).categories.length, 61);
    });
    await t.test('audit prestazioni: snapshot intero su una modifica di una spesa', async () => {
      const baseline = await owner.store.exportSnapshot();
      const previous = baseline.expenses[0]!;
      const events: { count: number; amount?: number; ms: number }[] = [];
      const started = performance.now();
      let stop: (() => void) | undefined;
      try {
        let receive: () => void;
        let fail: (error: Error) => void;
        const first = new Promise<void>((resolve, reject) => { receive = resolve; fail = reject; });
        stop = owner.store.watchExpenses((state) => {
          if (state.fromCache || state.pending) return;
          const amount = state.records.find((record) => record.id === previous.id)?.amount_minor;
          events.push({ count: state.records.length, amount, ms: Math.round(performance.now() - started) });
          receive();
        }, (error) => fail(error));
        await deadline(first);
        const updated = new Promise<void>((resolve, reject) => { receive = resolve; fail = reject; });
        await second.store.updateExpense(previous, { ...dataOf(previous), amount_minor: previous.amount_minor + 1 });
        await deadline(updated);
        assert.equal(events[0]?.count, baseline.expenses.length);
        assert.ok(events.some((event) => event.count === baseline.expenses.length && event.amount === previous.amount_minor + 1));
        t.diagnostic('Snapshot confermati, documenti emessi e ms: ' + JSON.stringify(events));
      } finally { stop?.(); }
    });
    await t.test('sostituzione interrotta fra due commit e recupero con il JSON originale', async (phase) => {
      const recovery = await recoveryCopy();
      const original = parseBackup(JSON.parse(recovery.json));
      assert.equal(original.expenses.length, 205);
      const commit = WriteBatch.prototype.commit;
      let batches = 0;
      const interruption = phase.mock.method(WriteBatch.prototype, 'commit', function (this: WriteBatch) {
        // The first deletion group commits against the emulator. Stop before submitting the second.
        if (++batches === 2) return Promise.reject(new Error('Test: local interruption before the next commit'));
        return commit.call(this);
      });
      try {
        await assert.rejects(owner.store.importRecords([], [], 'replace', [], [], [], [], [], [], [], recovery), /Sostituzione interrotta/);
      } finally {
        interruption.mock.restore();
      }
      assert.equal(batches, 2);
      const partial = await owner.store.exportSnapshot();
      assert.equal(partial.expenses.length, 5);
      assert.equal(partial.categories.length, original.categories.length);
      await replace(original.expenses, original.categories);
      assert.equal(makeBackup(await owner.store.exportSnapshot(), new Date(recovery.at)), recovery.json);
    });
    await t.test('importazione che sostituisce: elimina i dati precedenti e importa solo il file, ripetibile', async () => {
      const cats = [{ id: randomUUID(), label: `Sostituita ${suffix}`, icon: null }];
      const records = [{ ...(({ expense_id, ...data }) => ({ ...data, id: expense_id }))(expense()), category_id: cats[0]!.id, created_at: '2025-02-01T00:00:00.000Z' }];
      await assert.rejects(owner.store.importRecords(records, cats, 'replace'), /Verifica una copia di recupero/);
      const stale = await recoveryCopy();
      const intervening = expense();
      await second.store.createExpense(intervening);
      await assert.rejects(owner.store.importRecords(records, cats, 'replace', [], [], [], [], [], [], [], stale), /archivio è cambiato/);
      assert.equal((await getDocFromServer(ref(intervening.expense_id))).exists(), true);
      await replace(records, cats);
      let snapshot = await owner.store.exportSnapshot();
      assert.deepEqual(snapshot.expenses.map((r) => r.id), [records[0]!.id]);
      assert.deepEqual(snapshot.categories.map((r) => r.id), [cats[0]!.id]);
      await replace(records, cats);
      snapshot = await owner.store.exportSnapshot();
      assert.equal(snapshot.expenses.length, 1);
      assert.equal(snapshot.categories.length, 1);
      // Identical items are skipped, not deleted and rewritten: the revision did not move.
      assert.deepEqual([snapshot.expenses[0]!.revision, snapshot.categories[0]!.revision], [1, 1]);
      // Full JSON round trip of what is saved: export, parse, replace again, same archive.
      const restored = parseBackup(JSON.parse(makeBackup(snapshot)));
      await replace(restored.expenses, restored.categories);
      const after = await owner.store.exportSnapshot();
      assert.deepEqual(after.expenses.map((r) => [r.id, r.created_at, r.revision]), snapshot.expenses.map((r) => [r.id, r.created_at, r.revision]));
      // Model an interruption after a deletion committed: recover from the saved file using a
      // fresh copy of the partial archive as the precondition for this second replacement.
      const recoveryJson = makeBackup(after);
      await deleteDoc(ref(records[0]!.id));
      assert.equal((await getDocFromServer(ref(records[0]!.id))).exists(), false);
      const recovered = parseBackup(JSON.parse(recoveryJson));
      await replace(recovered.expenses, recovered.categories);
      assert.deepEqual(
        (await owner.store.exportSnapshot()).expenses.map((record) => [record.id, record.amount_minor, record.created_at]),
        recovered.expenses.map((record) => [record.id, record.amount_minor, record.created_at]),
      );
      // The old name is free again after the replacement.
      await owner.store.saveCategory(randomUUID(), `Gruppo ${suffix} 0`, null);
    });
    await t.test('elimina tutte le spese: solo le spese del proprietario, categorie conservate, ripetibile', async () => {
      await owner.store.createExpense(expense());
      const scanned = { ...expense(), category_id: randomUUID() };
      await owner.store.createQuickBatch([{ id: scanned.expense_id, request: scanned, receipt: { merchant: null, total_minor: null, date: null, items: [], discount_minor: null, provider: 'openai' } }]);
      const before = await owner.store.exportSnapshot();
      assert.ok(before.expenses.length >= 2 && before.receipts.length >= 1);
      assert.equal(await owner.store.removeAllExpenses(), before.expenses.length);
      const after = await owner.store.exportSnapshot();
      assert.deepEqual([after.expenses.length, after.receipts.length], [0, 0], 'con le spese anche i loro scontrini');
      assert.deepEqual(after.categories.map((c) => c.id).sort(), before.categories.map((c) => c.id).sort());
      assert.equal(await owner.store.removeAllExpenses(), 0);
    });
    await t.test('audit Rules: update e delete negati su una spesa esistente, anche con dati validi', async () => {
      const request = expense();
      await owner.store.createExpense(request);
      const patch = { amount_minor: 2300, revision: 2, updated_at: serverTimestamp() };
      for (const c of [intruder, anonymous]) {
        const target = doc(c.db, 'users', uid, 'expenses', request.expense_id);
        await denied(getDocFromServer(target));
        await denied(updateDoc(target, patch));
        await denied(deleteDoc(target));
      }
      const own = ref(request.expense_id);
      assert.equal((await getDocFromServer(own)).get('amount_minor'), request.amount_minor);
      await updateDoc(own, patch);
      assert.equal((await getDocFromServer(own)).get('amount_minor'), 2300);
    });
    await t.test('audit Rules: query globali, impostazioni ignote e scrittura owner negati', async () => {
      await denied(getDocsFromServer(collectionGroup(owner.db, 'expenses')));
      await denied(getDocsFromServer(collection(owner.db, 'config')));
      await denied(getDocFromServer(doc(owner.db, 'users', uid, 'settings', 'unknown')));
      await denied(setDoc(doc(owner.db, 'users', uid, 'settings', 'unknown'), {}));
      await denied(updateDoc(doc(owner.db, 'config', 'owner'), { uid }));
      await denied(deleteDoc(doc(owner.db, 'config', 'owner')));
    });
    await t.test('audit Rules: confine di tutte le collezioni applicative', async () => {
      const collections = ['expenses', 'categories', 'categoryNames', 'merchants', 'funds', 'movements', 'lists', 'listItems', 'templates', 'receipts', 'chats', 'sharedGroups', 'sharedEntries', 'trips'];
      for (const name of collections) {
        await getDocsFromServer(collection(owner.db, 'users', uid, name));
        await denied(getDocsFromServer(collection(intruder.db, 'users', uid, name)));
        await denied(getDocsFromServer(collection(anonymous.db, 'users', uid, name)));
      }
    });
    await t.test('da zero in Avanzata: nuova valuta, spesa vecchia in coda rifiutata, interruzione ripetibile, ripristino', async (phase) => {
      const own = (name: string) => collection(owner.db, 'users', uid, name);
      const amounts = ['expenses', 'funds', 'movements', 'lists', 'listItems', 'templates', 'merchants', 'receipts', 'sharedGroups', 'sharedEntries', 'trips', 'chats'];
      let archiveMoney = 'EUR';
      const seed = async () => {
        for (let i = 0; i < 2; i++) {
          const batch = writeBatch(owner.db);
          for (let j = 0; j < 210; j++) { const { expense_id, status_changes: _s, fund_id: _f, list_id: _l, list_items: _i, ...data } = expense();
            batch.set(ref(expense_id), { ...data, currency: archiveMoney, created_at: serverTimestamp(), updated_at: serverTimestamp(), revision: 1 }); }
          await batch.commit();
        }
        await owner.store.saveTrip(randomUUID(), { name: 'Londra', currency: 'GBP', start_date: '2026-12-24', end_date: null, rate: '1.2', archived: true });
        await owner.store.saveSharedGroup(randomUUID(), { name: 'Casa', self_id: randomUUID(), people: [{ id: randomUUID(), name: 'Anna' }] });
        owner.store.createList(randomUUID(), { name: 'Spesa', category_id: null, fund_id: null, unchecked: 'include', total_mode: 'simple' }, [{ name: 'Pane', position: 1 }]);
        await waitForPendingWrites(owner.db);
      };
      await seed();
      await owner.store.saveCategory(randomUUID(), 'Da tenere', null);
      const categories = (await owner.store.exportSnapshot()).categories;
      await assert.rejects(owner.store.startOver('KWD'));

      // A second session offline while the archive starts again.
      await disableNetwork(second.db);
      const late = expense();
      const lateOutcome = second.store.createExpense(late).then(() => null, (reason) => reason);
      const commit = WriteBatch.prototype.commit;
      let batches = 0;
      const interruption = phase.mock.method(WriteBatch.prototype, 'commit', function (this: WriteBatch) {
        return ++batches === 2 ? Promise.reject(new Error('Test: interruzione')) : commit.call(this);
      });
      try { await assert.rejects(owner.store.startOver('CHF'), /Operazione interrotta/); } finally { interruption.mock.restore(); }
      assert.equal((await owner.store.exportSnapshot()).currency, 'EUR');
      await owner.store.startOver('CHF');
      const empty = await owner.store.exportSnapshot();
      assert.equal(empty.currency, 'CHF');
      assert.deepEqual(empty.categories, categories);
      for (const name of amounts) assert.equal((await getDocsFromServer(own(name))).size, 0, name);
      assert.equal(hasAmounts(empty), false);
      await enableNetwork(second.db);
      assert.equal((await deadline(lateOutcome) as { code?: string } | null)?.code, 'permission-denied');
      assert.equal((await getDocFromServer(ref(late.expense_id))).exists(), false);

      // The reset: categories, their names and the currency too; the owner stays.
      archiveMoney = 'CHF';
      await seed();
      const room = randomUUID(), self = randomUUID();
      await hostRoom(owner.db, room, self, 'Casa', 'CHF', 'Emma');
      await renewInvite(owner.db, room);
      const guest = intruder.auth.currentUser!;
      const remote = doc(intruder.db, 'rooms', room);
      await accessRoom(intruder.db, guest, { room, code: (await getDocFromServer(inviteRef(owner.db, room))).data()!.code, recover: false }, false, 'Maria');
      await approve(owner.db, room, guest.uid);
      const people = (await getDocFromServer(remote)).data()!.people as { id: string; name: string }[];
      const person = people[0]!.id;
      const group = { name: 'Casa', self_id: self, people };
      const add = async () => {
        const id = randomUUID(), now = new Date().toISOString();
        await changeEntry(owner.db, uid, { ...group, id: room, revision: 1, created_at: now, updated_at: now }, id,
          { group_id: room, kind: 'expense', description: 'Cena', date: '2026-12-01', amount_minor: 1000, payer_id: self,
            shares: [{ person_id: person, amount_minor: 1000 }], category_id: null, fund_id: null });
        return (await getDocFromServer(doc(remote, 'entries', id))).data()!.created_at.toMillis();
      };
      const before = await add();
      await saveProfile(owner.db, uid, { name: 'Emma' });
      let cleared = false;
      await assert.rejects(intruder.store.erase(() => { cleared = true; }));
      assert.equal(cleared, false);
      await owner.store.erase(() => { cleared = true; });
      assert.equal(cleared, true);
      // Emptied for every device, not missing: a missing one would be filled again.
      assert.deepEqual((await getDocFromServer(profileRef(second.db, uid))).data(), emptyProfile);
      const marker = doc(second.db, 'users', uid, 'settings', 'roomReset');
      const at = (await getDocFromServer(marker)).data()!.at.toMillis();
      assert.ok(before < at && at < await add());
      assert.equal((await getDocsFromServer(collection(remote, 'entries'))).size, 2);
      await denied(getDocFromServer(doc(intruder.db, 'users', uid, 'settings', 'roomReset')));
      await denied(setDoc(marker, { at: Timestamp.fromMillis(0) }));
      for (const name of [...amounts, 'categories', 'categoryNames']) assert.equal((await getDocsFromServer(own(name))).size, 0, name);
      assert.equal((await getDocFromServer(doc(owner.db, 'users', uid, 'settings', 'currency'))).exists(), false);
      assert.equal(await checkOwnerAccess(owner.db, uid), 'owner');
      await owner.store.createExpense(expense());
    });
    await t.test('audit Auth: refresh del proprietario e cambio account sullo stesso client', async () => {
      const observed = await getDocsFromServer(collection(second.db, 'users', uid, 'expenses'));
      assert.ok(!observed.empty);
      assert.ok(await second.auth.currentUser?.getIdToken(true));
      assert.ok(!(await getDocsFromServer(collection(second.db, 'users', uid, 'expenses'))).empty);
      await signOut(second.auth);
      await signInWithCredential(second.auth, GoogleAuthProvider.credential(JSON.stringify({
        sub: '100000000000000000002', email: 'estraneo@example.com', email_verified: true,
      })));
      assert.notEqual(second.auth.currentUser?.uid, uid);
      assert.equal(await checkOwnerAccess(second.db, second.auth.currentUser!.uid), 'denied');
      await denied(getDocsFromServer(collection(second.db, 'users', uid, 'expenses')));
    });
    await t.test('logout revoca accesso ai dati del server', async () => {
      await signOut(second.auth);
      await denied(getDocsFromServer(collection(second.db, 'users', uid, 'expenses')));
    });
  } finally {
    for (const c of [owner, second, intruder, anonymous, otherProject]) { await terminate(c.db); await deleteApp(c.app); }
  }
});
