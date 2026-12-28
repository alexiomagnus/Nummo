import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

test('Hybrid invites stay on the configured development project and require local Firestore', () => {
  const run = (mode: string, script: string, endpoint = '127.0.0.1:8180') => execFileSync(process.execPath, [
    '--input-type=module', '-e', `
      import { inviteLink, recoveryLink, invitation } from './src/services/roomInvitation.ts';
      globalThis.location = { origin: 'http://localhost' };
      ${script}
    `,
  ], { encoding: 'utf8', env: {
    NODE_ENV: 'test', EXPO_PUBLIC_NUMMO_BACKEND: mode, EXPO_PUBLIC_FIRESTORE_EMULATOR: endpoint,
    EXPO_PUBLIC_FIREBASE_PROJECT_ID: 'test-project', EXPO_PUBLIC_FIREBASE_APP_ID: 'test-app',
    EXPO_PUBLIC_FIREBASE_API_KEY: 'test-key', EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN: 'test-project.firebaseapp.com',
  } }).trim();
  const url = run('hybrid', "console.log(recoveryLink(crypto.randomUUID(), crypto.randomUUID(), 'EUR'))");
  const check = (link: string) => 'console.log(Boolean(invitation(' + JSON.stringify(link) + ')))';
  assert.equal(run('hybrid', check(url)), 'true');
  assert.equal(run('hybrid', check(url), ''), 'false');
  assert.equal(run('cloud', check(url), ''), 'false');
  const data = JSON.parse(atob(url.split('#join=')[1]!));
  for (const change of [{ hybrid: undefined }, { projectId: 'other' }, { apiKey: 'other' }, { appId: 'other' }]) {
    assert.equal(run('hybrid', check('#join=' + btoa(JSON.stringify({ ...data, ...change })))), 'false');
  }
  // The common invitation: the same limits, short enough for a readable QR code.
  const common = run('hybrid', "console.log(inviteLink(crypto.randomUUID(), crypto.randomUUID(), 'EUR'))");
  assert.equal(run('hybrid', check(common)), 'true');
  assert.equal(run('hybrid', check(common), ''), 'false');
  assert.equal(run('cloud', check(common), ''), 'false');
  assert.equal(run('hybrid', check(common.replace('~hybrid', ''))), 'false');
  assert.equal(run('hybrid', check(common.replace('test-project', 'other'))), 'false');
  assert.equal(run('hybrid', check(common + '~x')), 'false');
  assert.equal(run('hybrid', check(common.replace(/~[0-9a-f-]{36}~EUR/, '~code~EUR'))), 'false');
  const parsed = JSON.parse(run('hybrid', 'console.log(JSON.stringify(invitation(' + JSON.stringify(common) + ')))'));
  assert.ok(parsed.code && !parsed.person && parsed.recover === false);
});

test('The name of a guest connection is safe for the Google window and unique per archive and project', async () => {
  const { connectionName } = await import('../src/services/rooms.ts');
  const config = { projectId: 'demo-a', appId: '1:2:web:3', apiKey: 'k_-1', authDomain: 'demo-a.firebaseapp.com' };
  const scope = JSON.stringify(['hybrid', null, 'local']);
  const name = connectionName(config, scope);
  assert.match(name, /^[A-Za-z0-9_]+$/);
  assert.equal(connectionName({ ...config }, scope), name);
  assert.equal(new Set([name, connectionName(config, scope + 'x'), connectionName({ ...config, projectId: 'demo_a' }, scope), connectionName({ ...config, apiKey: 'k-_1' }, scope)]).size, 4);
});
