import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { forgetJoin, inAppleBrowser, keepJoin, pendingJoin, redirectDomain, within } from '../src/services/roomSignIn.ts';

const page = (userAgent: string, standalone: boolean, hostname = 'demo-a.web.app') =>
  ({ window: { location: { hostname } }, navigator: { userAgent, standalone, maxTouchPoints: 5 } }) as any;

test('Only the Home Screen app of an iPhone, on the site of the host project, signs in with a redirect', () => {
  assert.equal(redirectDomain('demo-a', page('iPhone', true)), 'demo-a.web.app');
  assert.equal(redirectDomain('demo-a', page('iPhone', true, 'demo-a.firebaseapp.com')), 'demo-a.firebaseapp.com');
  assert.equal(redirectDomain('demo-b', page('iPhone', true)), null);
  assert.equal(redirectDomain('demo-a', page('iPhone', true, 'demo-a.web.app.example.com')), null);
  assert.equal(redirectDomain('demo-a', page('iPhone', false)), null);
  assert.equal(redirectDomain('demo-a', page('Android', true)), null);
  assert.equal(inAppleBrowser(page('iPhone', false)), true);
  assert.equal(inAppleBrowser(page('iPhone', true)), false);
  assert.equal(inAppleBrowser(page('Android', false)), false);
});

test('A request left for Google is read back whole and only until it is forgotten', () => {
  const values = new Map<string, string>();
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: {
    getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value), removeItem: (key: string) => values.delete(key),
  } });
  try {
    assert.equal(pendingJoin(), null);
    keepJoin({ url: 'link', name: 'Maria', from: 'room' });
    assert.deepEqual(pendingJoin(), { url: 'link', name: 'Maria', from: 'room' });
    forgetJoin();
    assert.equal(pendingJoin(), null);
    values.set('nummo.roomJoin.v1', '{"url":1}');
    assert.equal(pendingJoin(), null);
  } finally {
    if (previous) Object.defineProperty(globalThis, 'sessionStorage', previous); else delete (globalThis as any).sessionStorage;
  }
});

test('A sign-in without an answer ends with its code', async () => {
  await assert.rejects(within(new Promise(() => {}), 5, 'auth/home-screen-no-answer'), { code: 'auth/home-screen-no-answer' });
  assert.equal(await within(Promise.resolve(1), 1000, 'x'), 1);
});

test('The service worker leaves the sign-in pages of Firebase to the network', () => {
  assert.match(readFileSync('public/sw.js', 'utf8'), /startsWith\('\/__\/'\)\) return;[\s\S]*request\.mode === 'navigate'/);
});
