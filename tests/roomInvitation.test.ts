import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

test('Hybrid invites stay on the configured development project and require local Firestore', () => {
  const run = (mode: string, script: string, endpoint = '127.0.0.1:8180') => execFileSync(process.execPath, [
    '--input-type=module', '-e', `
      import { invite, invitation } from './src/services/roomInvitation.ts';
      globalThis.location = { origin: 'http://localhost' };
      ${script}
    `,
  ], { encoding: 'utf8', env: {
    NODE_ENV: 'test', EXPO_PUBLIC_NUMMO_BACKEND: mode, EXPO_PUBLIC_FIRESTORE_EMULATOR: endpoint,
    EXPO_PUBLIC_FIREBASE_PROJECT_ID: 'test-project', EXPO_PUBLIC_FIREBASE_APP_ID: 'test-app',
    EXPO_PUBLIC_FIREBASE_API_KEY: 'test-key', EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN: 'test-project.firebaseapp.com',
  } }).trim();
  const url = run('hybrid', "console.log(invite(crypto.randomUUID(), crypto.randomUUID(), 'EUR'))");
  const check = (link: string) => 'console.log(Boolean(invitation(' + JSON.stringify(link) + ')))';
  assert.equal(run('hybrid', check(url)), 'true');
  assert.equal(run('hybrid', check(url), ''), 'false');
  assert.equal(run('cloud', check(url), ''), 'false');
  const data = JSON.parse(atob(url.split('#join=')[1]!));
  for (const change of [{ hybrid: undefined }, { projectId: 'other' }, { apiKey: 'other' }, { appId: 'other' }]) {
    assert.equal(run('hybrid', check('#join=' + btoa(JSON.stringify({ ...data, ...change })))), 'false');
  }
});
