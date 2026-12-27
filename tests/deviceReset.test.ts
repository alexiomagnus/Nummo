import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { clearDeviceKeys } from '../src/services/deviceReset.ts';
import { createMemoryDatabase, localStoreNames } from '../src/services/localDatabase.ts';
import { createLocalStore, type ChangeChannel } from '../src/services/localStore.ts';

test('ripristino: toglie le chiavi di Nummo e lascia quelle di Firebase e degli account', () => {
  const kept = ['nummo.firebaseConfig.v1', 'nummo.expenseDraft.v1.uid-1', 'nummo.profile.v1.uid-1', 'nummo.notifications.v1.uid-1',
    'nummo.preferredCategories.v1.uid-1', 'nummo.defaultFund.v1.uid-1', 'nummo.defaultCategories.v1.uid-1', 'nummo.profileOffer.v1.uid-1', 'firebase:altro'];
  const gone = ['nummo.preferences.v1', 'nummo.storageMode.v1', 'nummo.session.hint.v1', 'nummo.receiptAi.keys.v1', 'nummo.receiptAi.v1', 'nummo.appLock.v1',
    'nummo.profile.v1', 'nummo.notifications.v1', 'nummo.notifications.v1.local', 'nummo.expenseDraft.v1.local', 'nummo.defaultCategories.v1.local',
    'nummo.preferredCategories.v1.local', 'nummo.boot-theme.v1', 'nummo.easterEgg.intro.fall.v1', 'nummo.futura.v1'];
  const values = new Map([...gone, ...kept].map((key) => [key, 'x']));
  clearDeviceKeys('local', { get length() { return values.size; }, key: (index) => [...values.keys()][index] ?? null, removeItem: (key) => { values.delete(key); } });
  assert.deepEqual([...values.keys()], kept);
});

test('ripristino in Avanzata: restano progetto, sessione e archivio Standard', () => {
  const kept = ['nummo.rooms.v1.scope', 'nummo.roomReset.v1.scope', 'nummo.firebaseConfig.v1', 'nummo.storageMode.v1', 'nummo.session.hint.v1', 'nummo.profile.v1', 'nummo.expenseDraft.v1.local', 'nummo.defaultCategories.v1.local', 'nummo.profile.v1.uid-2', 'nummo.profileOffer.v1.uid-2'];
  const gone = ['nummo.preferences.v1', 'nummo.receiptAi.keys.v1', 'nummo.appLock.v1', 'nummo.profile.v1.uid-1', 'nummo.expenseDraft.v1.uid-1', 'nummo.defaultCategories.v1.uid-1', 'nummo.profileOffer.v1.uid-1'];
  const values = new Map([...gone, ...kept].map((key) => [key, 'x']));
  clearDeviceKeys('uid-1', { get length() { return values.size; }, key: (index) => [...values.keys()][index] ?? null, removeItem: (key) => { values.delete(key); } });
  assert.deepEqual([...values.keys()], kept);
});

test('ripristino: svuota ogni raccolta, poi le preferenze, poi avvisa le altre schede', async () => {
  const db = createMemoryDatabase();
  const steps: string[] = [];
  const channel: ChangeChannel = { postMessage: (value) => { steps.push(String(value)); }, onmessage: null, close() {} };
  const store = createLocalStore(db, channel);
  await db.write(async (tx) => { for (const name of localStoreNames) tx.put(name, { id: randomUUID() }); });
  await store.erase(() => { steps.push('preferenze'); });
  assert.deepEqual(steps, ['preferenze', 'erased']);
  for (const name of localStoreNames) assert.deepEqual(await db.read((tx) => tx.getAll(name)), [], name);
  let told = 0;
  store.onErased(() => { told++; });
  channel.onmessage!({ data: 'erased' });
  assert.equal(told, 1);
});

test('ripristino: se l’archivio non si svuota le preferenze restano', async () => {
  const db = createMemoryDatabase();
  const store = createLocalStore({ ...db, write: () => Promise.reject(new Error('no')) }, null);
  let cleared = false;
  await assert.rejects(store.erase(() => { cleared = true; }));
  assert.equal(cleared, false);
});
