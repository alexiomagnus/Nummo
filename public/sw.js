// Nummo service worker: system notifications and the start without a connection. The page always comes from the network
// first, so a release shows at once; when the network fails the last complete version of the app opens (audit of 24 December),
// and /offline.html only when no version was kept yet. Only the site's own public files, never any data. Registered at startup by
// src/services/pushNotifications.ts as /sw.js, or /sw.js?push=<push service URL>&key=… when notifications are configured;
// the push service sends only the kind of reminder and, for a summary, its dates.
'use strict';

const params = new URL(self.location.href).searchParams;
const pushService = params.get('push') || '';
const texts = {
  it: {
    backup: { title: 'Promemoria backup', body: 'I dati di Nummo sono cambiati dall’ultimo backup. Tocca per esportarne una copia.' },
    summary: { title: 'Riepilogo spese pronto', body: 'Il riepilogo {period} è pronto. Tocca per vederlo.' },
    renewal: { title: 'Rinnovo in arrivo', body: 'Un abbonamento si rinnova {date}. Tocca per vedere i rinnovi.' },
    budget: { title: 'Budget superato', body: 'Hai superato il budget mensile di un fondo. Tocca per vedere i fondi.' },
    test: { title: 'Notifica push di prova', body: 'Arrivata dal servizio di notifiche: funzionano anche ad app chiusa.' },
    local: { title: 'Notifica di prova', body: 'Così appariranno le notifiche di Nummo su questo dispositivo.' },
    other: { title: 'Nuovo avviso', body: 'Tocca per aprire Nummo.' },
    snooze: 'Ricordamelo tra 3 giorni', months: ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'],
  },
  en: {
    backup: { title: 'Backup reminder', body: 'Your Nummo data changed since the last backup. Tap to export a copy.' },
    summary: { title: 'Spending summary ready', body: 'Your summary {period} is ready. Tap to see it.' },
    renewal: { title: 'Upcoming renewal', body: 'A subscription renews {date}. Tap to see your renewals.' },
    budget: { title: 'Over budget', body: 'You went over a fund’s monthly budget. Tap to see your funds.' },
    test: { title: 'Test push notification', body: 'Delivered by the notification service: they work even with the app closed.' },
    local: { title: 'Test notification', body: 'This is how Nummo notifications look on this device.' },
    other: { title: 'New notice', body: 'Tap to open Nummo.' },
    snooze: 'Remind me in 3 days', months: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  },
};
// 64×64 fully transparent PNG, inline: no network request, so it also works offline.
const blankIcon = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAAJ0lEQVR42u3BAQ0AAADCoPdPbQ43oAAAAAAAAAAAAAAAAAAAAIB3A0BAAAGveg7oAAAAAElFTkSuQmCC';
const civil = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
const day = (lang, date) => {
  const [, month, dd] = date.split('-').map(Number);
  const name = texts[lang].months[month - 1];
  return lang === 'it' ? `${dd} ${name}` : `${name} ${dd}`;
};
// Italian elides the article before a day read with a vowel (uno, otto, undici): "dall’8 al 14", "all’1", "l’11 novembre".
const elided = (date) => [1, 8, 11].includes(Number(date.slice(8, 10)));
const period = (lang, from, to) => lang === 'it'
  ? `${elided(from) ? 'dall’' : 'dal '}${day(lang, from)} ${elided(to) ? 'all’' : 'al '}${day(lang, to)}`
  : `for ${day(lang, from)} – ${day(lang, to)}`;
const on = (lang, date) => lang === 'it' ? `${elided(date) ? 'l’' : 'il '}${day(lang, date)}` : `on ${day(lang, date)}`;

const kinds = ['backup', 'summary', 'renewal', 'budget', 'test', 'local'];
// The page a tap opens: Nummo with the reminder in the query (read once and removed by the app, pushNotifications.ts).
function targetUrl(kind, from, to) {
  const url = new URL('/', self.location.origin);
  url.searchParams.set('notifica', kind);
  if (from && to) { url.searchParams.set('dal', from); url.searchParams.set('al', to); }
  return url.href;
}

// Titles never repeat "Nummo": the system already shows the app's name in the notification header.
function notification(data) {
  const lang = data && data.lang === 'en' ? 'en' : 'it';
  const kind = data && kinds.includes(data.kind) ? data.kind : 'other';
  const from = civil(data && data.from) ? data.from : null;
  const to = civil(data && data.to) ? data.to : null;
  const t = texts[lang];
  let body = t[kind].body;
  if (kind === 'summary') {
    const dates = civil(data.from) && civil(data.to) ? period(lang, data.from, data.to) : '';
    body = body.replace(' {period}', dates ? ` ${dates}` : '');
  }
  if (kind === 'renewal') {
    // Without a valid date the sentence still reads: "Un abbonamento si rinnova a breve.".
    body = civil(data.from) ? body.replace('{date}', on(lang, data.from))
      : body.replace(' {date}', lang === 'it' ? ' a breve' : ' soon');
  }
  return {
    title: t[kind].title,
    options: {
      // The app's mark is the small icon at the left (the badge). Android also shows `icon` as a large square image at the
      // right of the text, and when it is missing Chrome draws a grey circle with the site's initial instead: so `icon` is a
      // fully transparent image, which leaves nothing visible there (no app icon repeated, no placeholder).
      body, lang, icon: blankIcon, badge: '/icons/badge-96.png',
      // One notification per kind: a newer one replaces the older in place instead of piling up, silently (no second
      // sound or vibration for an updated reminder); only the tests alert again, so a repeated test is noticed.
      tag: `nummo-${kind}`, renotify: kind === 'test' || kind === 'local', timestamp: Date.now(),
      actions: kind === 'backup' ? [{ action: 'snooze', title: t.snooze }] : [],
      data: { kind, from, to, url: targetUrl(kind, from, to) },
    },
  };
}
const show = (data) => {
  const { title, options } = notification(data);
  return self.registration.showNotification(title, options);
};

// The offline page and what it shows. A new name for every change of these files: the old cache is deleted on activate.
const offlineCache = 'nummo-offline-v2';
const offlineFiles = ['/offline.html', '/fonts/GoogleSans-latin.woff2'];

// The app as last opened: its page under `appPage` and the files the page names. The page is written last, once every file is there,
// so an interrupted download leaves the previous version whole.
const appCache = 'nummo-app-v1';
const appPage = '/';
// How long a page may keep the network waiting when a version is already here (weak signal, connected without internet).
const networkWait = 4000;
const hashed = (path) => path.startsWith('/_expo/static/');
const filesIn = (text) => [...new Set(text.match(/\/(?:_expo\/static|fonts|icons)\/[\w./-]+\.\w+/g) || [])];
// During a release a file can be missing or answered with the page: neither may be kept in its place.
const usable = (response) => response.ok && !/text\/html/.test(response.headers.get('Content-Type') || '');

async function keepApp(response) {
  if (!response.ok || response.redirected || !/text\/html/.test(response.headers.get('Content-Type') || '')) return;
  const page = response.clone();
  const html = await response.text();
  const files = filesIn(html);
  if (!html.includes('id="root"') || !files.some(hashed)) return; // another page of the site
  const cache = await caches.open(appCache);
  const kept = await cache.match(appPage);
  if (kept && await kept.text() === html) return;
  let named = '';
  for (const path of files) {
    let file = hashed(path) ? await cache.match(path) : undefined;
    if (!file) {
      file = await fetch(path);
      if (!usable(file)) throw new Error(`${path}: ${file.status}`);
      await cache.put(path, file.clone());
    }
    if (path.endsWith('.js')) named += await file.text();
  }
  // Code loaded on request (Advanced): kept when it is used, or now if the browser already has it. Never downloaded only for this.
  const later = filesIn(named).filter((path) => hashed(path) && !files.includes(path));
  for (const path of later) {
    if (await cache.match(path)) continue;
    const file = await fetch(path, { cache: 'only-if-cached', mode: 'same-origin' }).catch(() => null);
    if (file && usable(file)) await cache.put(path, file);
  }
  await cache.put(appPage, page);
  const current = [appPage, ...files, ...later];
  for (const request of await cache.keys()) if (!current.includes(new URL(request.url).pathname)) await cache.delete(request);
}
const fromCache = (name, path) => caches.open(name).then((cache) => cache.match(path)).catch(() => undefined);

self.addEventListener('install', (event) => {
  // Fetched fresh (not from the HTTP cache); a failure must not stop the notifications, so it is never fatal.
  event.waitUntil(caches.open(offlineCache)
    .then((cache) => cache.addAll(offlineFiles.map((path) => new Request(path, { cache: 'reload' }))))
    .catch(() => {})
    // The page that registered the worker was loaded without it: its files are taken now, mostly from the browser's cache.
    .then(() => fetch(appPage)).then(keepApp).catch(() => {})
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', (event) => event.waitUntil(caches.keys()
  .then((names) => Promise.all(names.filter((name) => (name.startsWith('nummo-offline-') && name !== offlineCache) || (name.startsWith('nummo-app-') && name !== appCache))
    .map((name) => caches.delete(name))))
  .then(() => self.clients.claim())));

async function openPage(network) {
  const saved = () => fromCache(appCache, appPage);
  let timer;
  const slow = new Promise((resolve) => { timer = setTimeout(resolve, networkWait); }).then(saved);
  try {
    // No version kept: the network is waited for as long as it takes.
    return await Promise.race([network, slow.then((page) => page || network)]);
  } catch {
    return await saved() || await fromCache(offlineCache, '/offline.html') || Response.error();
  } finally { clearTimeout(timer); }
}
// Files named by their content never change: the copy kept here is as good as the network's.
async function openHashed(event) {
  const path = new URL(event.request.url).pathname;
  const kept = await fromCache(appCache, path);
  if (kept) return kept;
  const response = await fetch(event.request);
  // Outside the answer: a full disk must not stop the app from opening.
  if (usable(response) && path.endsWith('.js')) {
    const copy = response.clone();
    event.waitUntil(caches.open(appCache).then(async (cache) => { if (await cache.match(appPage)) await cache.put(path, copy); }).catch(() => {}));
  }
  return response;
}
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // Firebase's own pages (the Google sign-in): never answered with the app.
  if (url.pathname.startsWith('/__/')) return;
  if (request.mode === 'navigate') {
    const network = fetch(request);
    event.waitUntil(network.then((response) => keepApp(response.clone())).catch(() => {}));
    event.respondWith(openPage(network));
  } else if (hashed(url.pathname)) {
    event.respondWith(openHashed(event));
  } else if (/^\/(?:fonts|icons)\//.test(url.pathname)) {
    event.respondWith(fetch(request).catch(async () => await fromCache(appCache, url.pathname) || await fromCache(offlineCache, url.pathname) || Response.error()));
  }
});

// What a push carries: the JSON object of the push service ({ kind, lang, from?, to? }). Anything else is read as
// leniently as possible: a text holding JSON, or just the name of a kind ("backup"); otherwise nothing (generic text).
function readPush(message) {
  if (!message) return null;
  try {
    const value = message.json();
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch { /* not JSON: try the text */ }
  let text = '';
  try { text = String(message.text() || '').trim(); } catch { return null; }
  return kinds.includes(text) ? { kind: text } : null;
}
// Every push must show a notification (browsers require it): an unreadable message shows the generic one, and so does
// a failure while showing the real one.
self.addEventListener('push', (event) => {
  const data = readPush(event.data);
  event.waitUntil(show(data).catch(() => show(null)));
});

// The local visual test of the settings page: same code path as a real push, but nothing leaves the device.
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'nummo-local-test') event.waitUntil(show({ kind: 'local', lang: event.data.lang }));
});

// Postponements chosen on a notification, read (and cleared) by the app at its next start.
function recordSnooze(at) {
  return new Promise((resolve) => {
    const open = indexedDB.open('nummo-push', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('events', { autoIncrement: true });
    open.onerror = () => resolve();
    open.onsuccess = () => {
      const tx = open.result.transaction('events', 'readwrite');
      tx.objectStore('events').add({ type: 'snooze', at });
      tx.oncomplete = tx.onerror = () => { open.result.close(); resolve(); };
    };
  });
}
async function post(path, body) {
  if (!pushService) return;
  const subscription = await self.registration.pushManager.getSubscription();
  if (!subscription) return;
  await fetch(new URL(path, pushService), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ subscription: subscription.toJSON(), ...body }) });
}

// Tap, the same on phones and computers: the app opens on the page of that reminder, reusing a window already open on
// Nummo when there is one (the focused one first). That window gets a message and moves to the page by itself, without
// a reload (drafts and state stay); only when the message cannot be delivered it is navigated to `data.url`, and with
// no usable window a new one opens there.
self.addEventListener('notificationclick', (event) => {
  const data = event.notification.data || {};
  event.notification.close();
  if (event.action === 'snooze') {
    event.waitUntil(Promise.all([recordSnooze(new Date().toISOString()), post('v1/snooze', {}).catch(() => {})]));
    return;
  }
  const kind = kinds.includes(data.kind) ? data.kind : 'other';
  const from = civil(data.from) ? data.from : null;
  const to = civil(data.to) ? data.to : null;
  // Only an address of this origin: a notification never sends the user elsewhere.
  let url = targetUrl(kind, from, to);
  try { if (typeof data.url === 'string' && new URL(data.url).origin === self.location.origin) url = new URL(data.url).href; } catch { /* rebuilt above */ }
  const message = { type: 'nummo-notification', kind, from, to };
  event.waitUntil((async () => {
    const windows = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true }))
      .filter((client) => { try { return new URL(client.url).origin === self.location.origin; } catch { return false; } });
    const open = windows.find((client) => client.focused) || windows[0];
    if (open) {
      let delivered = true;
      try { open.postMessage(message); } catch { delivered = false; }
      let target = open;
      if (!delivered && typeof open.navigate === 'function') {
        try { target = await open.navigate(url); } catch { target = null; }
      }
      if (target) {
        try { await target.focus(); } catch { /* focus not allowed: the page still moves */ }
        return;
      }
    }
    await self.clients.openWindow(url);
  })());
});

// The browser replaced the subscription: subscribe again with the same key and move the reminders to it. The old
// one is sent whole: its keys prove to the push service that the reminders belong to this browser.
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil((async () => {
    const key = params.get('key');
    if (!key || !pushService) return;
    const padded = key.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (key.length % 4)) % 4);
    const applicationServerKey = Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
    const subscription = event.newSubscription || await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
    const old = event.oldSubscription ? event.oldSubscription.toJSON() : null;
    if (old) await fetch(new URL('v1/renew', pushService), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ subscription: subscription.toJSON(), old }) });
  })());
});
