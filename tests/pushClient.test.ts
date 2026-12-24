import assert from 'node:assert/strict';
import test from 'node:test';

// The browser side of the registration, with a fake browser and push service. The configuration is read when the module
// loads, so this file loads its own copy.
type Client = typeof import('../src/services/pushNotifications.ts');
async function client(statuses: number[]) {
  const saved = new Map(['window', 'navigator', 'Notification', 'fetch'].map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  const define = (name: string, value: unknown) => Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  const env = { url: process.env.EXPO_PUBLIC_NUMMO_PUSH_URL, key: process.env.EXPO_PUBLIC_NUMMO_PUSH_KEY };
  process.env.EXPO_PUBLIC_NUMMO_PUSH_URL = 'https://push.example';
  process.env.EXPO_PUBLIC_NUMMO_PUSH_KEY = 'A'.repeat(87);
  let made = 0;
  let current: ReturnType<typeof make> | null = null;
  const make = () => {
    const id = ++made;
    return { options: { applicationServerKey: new Uint8Array(65).buffer }, toJSON: () => ({ endpoint: `device-${id}` }), unsubscribe: async () => { current = null; return true; } };
  };
  const pushManager = { getSubscription: async () => current, subscribe: async () => (current = make()) };
  const reg = { pushManager };
  const sent: string[] = [];
  define('navigator', { serviceWorker: { register: async () => reg, ready: Promise.resolve(reg), getRegistration: async () => reg, addEventListener: () => {} } });
  define('Notification', { permission: 'granted' });
  define('fetch', async (_url: URL, init: RequestInit) => {
    sent.push((JSON.parse(String(init.body)) as { subscription: { endpoint: string } }).subscription.endpoint);
    return new Response('{}', { status: statuses.shift() ?? 200 });
  });
  const module = await import(`../src/services/pushNotifications.ts?client=${Math.random()}`) as Client;
  const restore = () => {
    for (const [name, descriptor] of saved) if (descriptor) Object.defineProperty(globalThis, name, descriptor); else Reflect.deleteProperty(globalThis, name);
    for (const [name, value] of [['EXPO_PUBLIC_NUMMO_PUSH_URL', env.url], ['EXPO_PUBLIC_NUMMO_PUSH_KEY', env.key]] as const)
      if (value === undefined) delete process.env[name]; else process.env[name] = value;
  };
  return { module, sent, restore, current: () => current?.toJSON().endpoint ?? null };
}

test('push client: sottoscrizione non riconosciuta (401) sostituita con una nuova, una volta sola', async () => {
  const c = await client([200, 401, 200, 401, 401]);
  try {
    assert.equal(await c.module.enablePush('it', []), 'active');
    assert.equal(await c.module.syncPush('it', []), true);
    assert.deepEqual(c.sent, ['device-1', 'device-1', 'device-2']);
    assert.equal(c.current(), 'device-2');
    await assert.rejects(c.module.syncPush('it', []), { status: 401 });
    assert.deepEqual(c.sent.slice(3), ['device-2', 'device-3']);
  } finally { c.restore(); }
});

test('push client: un altro errore del servizio conserva la sottoscrizione; all’attivazione fallita non ne resta nessuna', async () => {
  const c = await client([200, 503, 401, 503]);
  try {
    await c.module.enablePush('it', []);
    await assert.rejects(c.module.syncPush('it', []), { status: 503 });
    assert.equal(c.current(), 'device-1');
    await assert.rejects(c.module.enablePush('it', []), { status: 503 });
    assert.equal(c.current(), null, 'anche quella nuova viene tolta');
  } finally { c.restore(); }
});
