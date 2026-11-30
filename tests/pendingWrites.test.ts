import assert from 'node:assert/strict';
import { test } from 'node:test';
import { trackPendingWrites } from '../src/services/pendingWrites.ts';

test('scritture Firestore: avviso immediato fino alla conclusione di tutte le scritture in coda', async () => {
  const page = new EventTarget();
  const track = trackPendingWrites(page);
  const first = Promise.withResolvers<number>();
  const second = Promise.withResolvers<void>();
  const canLeave = () => page.dispatchEvent(new Event('beforeunload', { cancelable: true }));
  assert.equal(canLeave(), true);
  const save = track(first.promise);
  const rejected = assert.rejects(track(second.promise), /rifiutato/);
  assert.equal(canLeave(), false);
  first.resolve(1);
  assert.equal(await save, 1);
  assert.equal(canLeave(), false);
  second.reject(new Error('rifiutato'));
  await rejected;
  assert.equal(canLeave(), true);
});
