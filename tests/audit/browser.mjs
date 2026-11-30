import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { brotliCompressSync, gzipSync } from 'node:zlib';

const dist = resolve(process.argv[2] ?? 'dist-demo');
const runs = Number(process.argv[3] ?? 3);
assert.ok(Number.isInteger(runs) && runs > 0);
const cspCheck = process.env.NUMMO_AUDIT_CSP === '1';
const firestoreReload = process.env.NUMMO_AUDIT_FIRESTORE_RELOAD === '1';
const hostingHeaders = JSON.parse(readFileSync('firebase.json', 'utf8')).hosting.headers;
const contentSecurityPolicy = hostingHeaders.find(({ source }) => source === '**').headers
  .find(({ key }) => key === 'Content-Security-Policy').value;
const html = readFileSync(join(dist, 'index.html'), 'utf8');
const bundles = [...html.matchAll(/src="(\/[^"]+\.js)"/g)].map((match) => match[1]);
assert.ok(bundles.length > 0, 'Expected entry script in exported index.html');
const size = bundles.map((path) => {
  const raw = readFileSync(join(dist, path));
  return { path, bytes: raw.length, gzip: gzipSync(raw).length, brotli: brotliCompressSync(raw).length };
});
const files = new Map(['/index.html', ...bundles].map((path) =>
  [JSON.stringify([join(dist, path), true]), brotliCompressSync(readFileSync(join(dist, path)))]));
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
// Serve only the vendored browser SDK and this fixture on loopback, without using a CDN or cloud credentials.
const sdkFiles = new Map(firestoreReload ? ['app', 'auth', 'firestore'].map((name) => [
  `/_audit/firebase-${name}.js`, readFileSync(`node_modules/firebase/firebase-${name}.js`, 'utf8')
    .replace(/(from["'])https:\/\/www\.gstatic\.com\/firebasejs\/[^/]+\//g, '$1/_audit/'),
]) : []);
const auditPage = `<!doctype html><meta charset="utf-8"><script type="module">
  import {initializeApp} from './firebase-app.js';
  import {initializeAuth, connectAuthEmulator, GoogleAuthProvider, signInWithCredential} from './firebase-auth.js';
  import * as fs from './firebase-firestore.js';
  window.reloadAudit = (async () => {
    const {searchParams} = new URL(location.href);
    const persistent = searchParams.get('cache') === 'persistent';
    const id = searchParams.get('id');
    const app = initializeApp({apiKey:'demo-key', projectId:'demo-nummo'});
    const auth = initializeAuth(app);
    connectAuthEmulator(auth, 'http://127.0.0.1:${Number(process.env.AUTH_PORT ?? 29199)}', {disableWarnings:true});
    await signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({
      sub:'100000000000000000001', email:'proprietario@example.com', email_verified:true,
    })));
    const db = fs.initializeFirestore(app, {localCache:persistent
      ? fs.persistentLocalCache({tabManager:fs.persistentMultipleTabManager()}) : fs.memoryLocalCache()});
    fs.connectFirestoreEmulator(db, '127.0.0.1', ${Number(process.env.FIRESTORE_PORT ?? 28180)});
    const ref = fs.doc(db, 'users', auth.currentUser.uid, 'templates', id);
    return {
      async queue() {
        if ((await fs.getDocFromServer(ref)).exists()) throw new Error('Unexpected existing template');
        await fs.disableNetwork(db);
        const local = new Promise((resolve, reject) => {
          const stop = fs.onSnapshot(ref, {includeMetadataChanges:true}, (snapshot) => {
            if (!snapshot.exists() || !snapshot.metadata.hasPendingWrites) return;
            stop(); resolve(true);
          }, reject);
        });
        fs.setDoc(ref, {description:'Audit offline', amount_minor:500, category_id:id, fund_id:null, merchant:null,
          date:'2026-11-01', created_at:fs.serverTimestamp(), updated_at:fs.serverTimestamp()}).catch(() => {});
        return local;
      },
      async confirmAfterReopen() {
        await fs.waitForPendingWrites(db);
        const remote = await fs.getDocFromServer(ref);
        return {exists:remote.exists(), pending:remote.metadata.hasPendingWrites, description:remote.data()?.description ?? null};
      },
    };
  })();
</script>`;
let available = true;
const server = createServer((req, res) => {
  if (!available) { req.socket.destroy(); return; }
  try {
    const path = new URL(req.url, 'http://localhost').pathname;
    if (firestoreReload && path === '/_audit/firestore.html') {
      res.writeHead(200, { 'Content-Type': 'text/html', 'Cache-Control': 'no-store' }).end(auditPage);
      return;
    }
    if (sdkFiles.has(path)) {
      res.writeHead(200, { 'Content-Type': 'text/javascript' }).end(sdkFiles.get(path));
      return;
    }
    const file = resolve(dist, '.' + (path === '/' ? '/index.html' : path));
    if (!file.startsWith(dist + sep) || !statSync(file).isFile()) throw new Error('missing');
    const ext = extname(file);
    const compressed = ['.js', '.html'].includes(ext) && /\bbr\b/.test(req.headers['accept-encoding'] ?? '');
    const key = JSON.stringify([file, compressed]);
    if (!files.has(key)) {
      const raw = readFileSync(file);
      files.set(key, compressed ? brotliCompressSync(raw) : raw);
    }
    const body = files.get(key);
    res.writeHead(200, {
      'Content-Type': mime[ext] ?? 'application/octet-stream',
      'Content-Length': body.length,
      'Cache-Control': path.startsWith('/_expo/static/') ? 'public, max-age=31536000, immutable' : 'no-cache',
      ...(cspCheck ? { 'Content-Security-Policy': contentSecurityPolicy } : {}),
      ...(compressed ? { 'Content-Encoding': 'br' } : {}),
    });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((ok, fail) => {
  server.once('error', fail);
  server.listen(0, '127.0.0.1', ok);
});
const origin = `http://127.0.0.1:${server.address().port}`;
const probe = `(() => {
  window.auditPolicyViolations = [];
  document.addEventListener('securitypolicyviolation', (event) => {
    window.auditPolicyViolations.push([event.effectiveDirective, event.blockedURI]);
  });
  const entries = window.auditEntries = { lcp: [], shifts: [], events: [] };
  for (const [type, key] of [['largest-contentful-paint','lcp'], ['layout-shift','shifts'], ['event','events']]) {
    new PerformanceObserver((list) => entries[key].push(...list.getEntries().map((e) =>
      ({ start: e.startTime, value: e.value, recent: e.hadRecentInput, duration: e.duration, id: e.interactionId }))))
      .observe({ type, buffered: true, ...(type === 'event' ? { durationThreshold: 16 } : {}) });
  }
  const ready = () => {
    if (document.querySelector('[role=navigation]') && !document.querySelector('[aria-label="Caricamento dei dati"]')) {
      window.auditReady = performance.now();
    } else requestAnimationFrame(ready);
  };
  requestAnimationFrame(ready);
})();`;

async function waitFor(action, name, timeout = 15000) {
  const end = Date.now() + timeout;
  do {
    const result = await action();
    if (result) return result;
    await delay(75);
  } while (Date.now() < end);
  throw new Error('Timeout: ' + name);
}

function connect(url) {
  return new Promise((ready, fail) => {
    const socket = new WebSocket(url);
    const pending = new Map();
    let id = 0;
    socket.onmessage = ({ data }) => {
      const message = JSON.parse(data);
      const call = pending.get(message.id);
      if (!call) return;
      pending.delete(message.id);
      clearTimeout(call.timer);
      if (message.error) call.reject(new Error(JSON.stringify(message.error)));
      else call.resolve(message.result);
    };
    socket.onclose = () => {
      for (const call of pending.values()) {
        clearTimeout(call.timer);
        call.reject(new Error('Chromium CDP disconnected'));
      }
      pending.clear();
    };
    socket.onerror = fail;
    socket.onopen = () => ready({
      send(method, params = {}) {
        return new Promise((resolve, reject) => {
          const request = ++id;
          const timer = setTimeout(() => { pending.delete(request); reject(new Error('CDP timeout: ' + method)); }, 15000);
          pending.set(request, { resolve, reject, timer });
          socket.send(JSON.stringify({ id: request, method, params }));
        });
      },
      close: () => socket.close(),
    });
  });
}

async function run(profile, verifyOffline) {
  const dir = mkdtempSync(join(tmpdir(), 'nummo-audit-chromium-'));
  const child = spawn('chromium', ['--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--disable-background-networking', '--no-proxy-server',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1',
    '--remote-debugging-port=0', `--user-data-dir=${dir}`, 'about:blank'], { stdio: 'ignore' });
  const closed = once(child, 'close');
  // Observe spawn failures even if the debugging endpoint is still being polled.
  void closed.catch(() => {});
  let cdp;
  try {
    const url = await waitFor(async () => {
      if (child.exitCode !== null) throw new Error('Chromium exited before opening CDP');
      try {
        const port = readFileSync(join(dir, 'DevToolsActivePort'), 'utf8').split('\n')[0];
        const targets = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
        return targets.find((target) => target.type === 'page')?.webSocketDebuggerUrl;
      } catch { return null; }
    }, 'Chromium CDP');
    cdp = await connect(url);
    const { send } = cdp;
    const evaluate = async (expression) => {
      const value = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (value.exceptionDetails) throw new Error(value.exceptionDetails.exception?.description ?? value.exceptionDetails.text);
      return value.result.value;
    };
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setBlockedURLs', { urls: ['https://*'] });
    await send('Emulation.setDeviceMetricsOverride', { width: profile.width, height: profile.height,
      deviceScaleFactor: profile.mobile ? 2.625 : 1, mobile: profile.mobile });
    if (profile.mobile) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
    await send('Page.navigate', { url: origin + '/manifest.webmanifest' });
    await waitFor(() => evaluate(`location.origin === ${JSON.stringify(origin)}`), 'loopback origin');
    await evaluate("localStorage.setItem('nummo.storageMode.v1', 'standard'); localStorage.setItem('nummo.preferences.v1','{\"language\":\"it\"}')");
    // A single category in the oldest supported schema. The app opens and migrates this disposable archive itself.
    await evaluate(`new Promise((resolve, reject) => {
      const open = indexedDB.open('nummo-local', 1);
      open.onupgradeneeded = () => {
        for (const store of ['expenses','categories','funds','movements','lists','listItems','settings','meta'])
          open.result.createObjectStore(store, {keyPath:'id'});
        open.transaction.objectStore('categories').put({ id:'22222222-2222-4222-8222-222222222222',
          label:'Audit', icon:null, name_key:'n-audit', revision:1, updated_at:'2025-01-01T00:00:00.000Z' });
      };
      open.onerror = () => reject(open.error);
      open.onsuccess = () => { open.result.close(); resolve(true); };
    })`);
    await send('Page.addScriptToEvaluateOnNewDocument', { source: probe });
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setCPUThrottlingRate', { rate: profile.cpu });
    if (profile.mobile) await send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 200000, uploadThroughput: 93750 });

    const marker = '<b data-audit-marker>Test</b>';
    const link = origin + '/#nuova?' + new URLSearchParams({ importo: '1,25', descrizione: marker, categoria: 'Audit' });
    await send('Page.navigate', { url: link });
    await waitFor(() => evaluate(`!!window.auditReady && [...document.querySelectorAll('input,textarea')].some(e => e.value === ${JSON.stringify(marker)})`), 'Standard and literal form prefill');
    assert.equal(await evaluate("document.querySelector('[data-audit-marker]') === null"), true);
    await delay(600);
    const metrics = await evaluate(`(() => {
      const nav = performance.getEntriesByType('navigation')[0];
      const { lcp, shifts } = auditEntries;
      let start = 0, last = -Infinity, sum = 0, cls = 0;
      for (const shift of shifts.filter((entry) => !entry.recent)) {
        if (shift.start - last >= 1000 || shift.start - start >= 5000) { start = shift.start; sum = 0; }
        last = shift.start; sum += shift.value; cls = Math.max(sum, cls);
      }
      return { ttfb: nav.responseStart, fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime,
        lcp: lcp.at(-1)?.start, cls, ready: auditReady,
        jsTransferBytes: performance.getEntriesByType('resource').filter(e => new URL(e.name).pathname.endsWith('.js')).reduce((n,e) => n + e.transferSize, 0),
        nodes: document.querySelectorAll('*').length };
    })()`);
    assert.ok(metrics.fcp > 0 && metrics.lcp > 0 && metrics.ready > 0, 'Expected startup observations');
    const save = `[...document.querySelectorAll('button,[role=button]')].find(e =>
      !e.closest('[inert]') && e.getClientRects().length && e.textContent.trim() === 'Salva spesa')`;
    const point = await waitFor(() => evaluate(`(() => {
      const e = ${save}; if (!e || e.disabled || e.getAttribute('aria-disabled') === 'true') return null;
      e.scrollIntoView({block:'center'}); const r = e.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    })()`), 'save button');
    if (profile.mobile) {
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, ...point });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, ...point });
    }
    await waitFor(() => evaluate(`![...document.querySelectorAll('input,textarea')].some(e => e.value === ${JSON.stringify(marker)})`), 'save clears description');
    await delay(300);
    metrics.interaction = await evaluate('Math.max(0, ...auditEntries.events.filter(e => e.id).map(e => e.duration)) || null');
    await evaluate(`[...document.querySelectorAll('[role=navigation] [role=button]')].find(e => e.textContent === 'Uscite').click()`);
    await waitFor(() => evaluate(`document.body.textContent.includes(${JSON.stringify(marker)})`), 'saved description displayed as text');
    assert.equal(await evaluate("document.querySelector('[data-audit-marker]') === null"), true);

    if (verifyOffline) {
      if (cspCheck) assert.deepEqual(await evaluate('auditPolicyViolations'), []);
      await waitFor(() => evaluate('!!navigator.serviceWorker.controller'), 'active service worker controlling application');
      const installability = await send('Page.getInstallabilityErrors');
      metrics.installabilityErrors = installability.installabilityErrors.map((entry) => entry.errorId);
      const cached = await evaluate(`(async () => (await (await caches.open('nummo-offline-v2')).keys()).map(r => new URL(r.url).pathname).sort())()`);
      assert.deepEqual(cached, ['/fonts/GoogleSans-latin.woff2', '/offline.html']);
      // Disconnect the static server so the service worker's own fetch also fails.
      available = false;
      await send('Page.navigate', { url: origin + '/?audit-offline=1' });
      await waitFor(() => evaluate("location.search === '?audit-offline=1' && !!document.querySelector('#nummo-offline')"), 'offline document');
      assert.match(await evaluate('document.body.textContent'), /offline|connessione/i);
      if (cspCheck) {
        // The offline script controls the language, not just the static Italian HTML.
        available = true;
        await evaluate(`localStorage.setItem('nummo.preferences.v1', '{"language":"en"}')`);
        available = false;
        await send('Page.navigate', { url: origin + '/?audit-offline=en' });
        await waitFor(() => evaluate('document.documentElement?.lang === "en"'), 'translated offline page under CSP');
        assert.deepEqual(await evaluate('auditPolicyViolations'), []);
        await evaluate(`localStorage.setItem('nummo.preferences.v1', '{"language":"it"}')`);
        metrics.cspChecked = true;
      }
      available = true;
      await send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
      await send('Page.navigate', { url: origin + '/' });
      await waitFor(() => evaluate('!!window.auditReady'), 'online recovery');
      await evaluate(`[...document.querySelectorAll('[role=navigation] [role=button]')].find(e => e.textContent === 'Uscite').click()`);
      await waitFor(() => evaluate(`document.body.textContent.includes(${JSON.stringify(marker)})`), 'IndexedDB survives offline navigation');
    }
    if (process.env.NUMMO_AUDIT_PRIVACY === '1') {
      const language = profile.mobile ? 'en' : 'it';
      const names = language === 'en'
        ? { notice: 'Offline copy still on this device', dismiss: 'Got it', receipts: 'Receipts', scan: 'Receipt scanning', remember: 'Remember the API key on this device' }
        : { notice: 'Copia offline ancora presente', dismiss: 'Ho capito', receipts: 'Lista scontrini', scan: 'Scansione dello scontrino', remember: 'Ricorda la chiave API su questo dispositivo' };
      await evaluate(`localStorage.setItem('nummo.preferences.v1', JSON.stringify({language:${JSON.stringify(language)}}));
        sessionStorage.setItem('nummo.firestore.cacheCleanup.v1', '1')`);
      await send('Page.navigate', { url: origin + '/?audit-privacy=1' });
      const textVisible = (text) => evaluate(`document.body?.textContent.includes(${JSON.stringify(text)})`);
      await waitFor(() => textVisible(names.notice), 'cache cleanup notice');
      const click = (name) => waitFor(() => evaluate(`(() => {
        const name = ${JSON.stringify(name)};
        const target = [...document.querySelectorAll('button,[role=button],[role=menuitem],[role=switch],[role=radio]')]
          .find(e => e.getClientRects().length && !e.closest('[inert]') && !e.disabled && e.getAttribute('aria-disabled') !== 'true'
            && (e.getAttribute('aria-label') === name || e.textContent.trim() === name));
        if (!target) return false;
        target.click();
        return true;
      })()`), name);
      await click(names.dismiss);
      assert.equal(await evaluate("sessionStorage.getItem('nummo.firestore.cacheCleanup.v1')"), null);
      await click('Menu');
      await click(names.receipts);
      await click(names.scan);
      await click('OpenAI');
      await waitFor(() => evaluate(`(() => {
        const input = document.querySelector('input[type=password]');
        if (!input) return false;
        input.focus();
        return document.activeElement === input;
      })()`), 'API key input');
      await send('Input.insertText', { text: 'audit-synthetic-key' });
      await waitFor(() => evaluate("document.querySelector('input[type=password]')?.value === 'audit-synthetic-key'"), 'typed synthetic API key');
      const readKey = () => evaluate("localStorage.getItem('nummo.receiptAi.keys.v1')");
      assert.equal(await readKey(), null);
      await click(names.remember);
      await waitFor(async () => (await readKey())?.includes('audit-synthetic-key'), 'explicit key persistence');
      await click(names.remember);
      await waitFor(async () => (await readKey()) === null, 'stored key removed');
      assert.equal(await evaluate("document.querySelector('input[type=password]')?.value"), 'audit-synthetic-key');
      metrics.privacyUiChecked = language;
    }
    if (process.env.NUMMO_AUDIT_SPLIT === '1') {
      const loadedScripts = "performance.getEntriesByType('resource').map(entry => new URL(entry.name).pathname).filter(path => path.endsWith('.js'))";
      const extraScripts = async () => (await evaluate(loadedScripts)).filter((path) => !bundles.includes(path));
      assert.deepEqual(await extraScripts(), [], 'Standard should load only the entry scripts');
      const language = profile.mobile ? 'en' : 'it';
      const names = language === 'en'
        ? { advanced: 'Advanced', signIn: 'Sign in with Google', error: 'Advanced mode unavailable', back: 'Choose another mode' }
        : { advanced: 'Avanzata', signIn: 'Accedi con Google', error: 'Avanzata non disponibile', back: 'Scegli un’altra modalità' };
      await evaluate(`localStorage.removeItem('nummo.storageMode.v1');
        localStorage.setItem('nummo.preferences.v1', JSON.stringify({language:${JSON.stringify(language)}}))`);
      await send('Page.navigate', { url: origin + '/?audit-split=first' });
      const advanced = `document.querySelector('[role=group][aria-label="${names.advanced}"] button, [role=group][aria-label="${names.advanced}"] [role=button]')`;
      await waitFor(() => evaluate(`!!(${advanced})`), 'Advanced mode choice');
      await evaluate(`${advanced}.click()`);
      const visible = (label) => evaluate(`document.body?.textContent.includes(${JSON.stringify(label)})`);
      await waitFor(() => visible(names.signIn), 'signed-out Advanced screen');
      if (cspCheck) assert.deepEqual(await evaluate('auditPolicyViolations'), []);
      const chunks = await extraScripts();
      assert.ok(chunks.length > 0, 'Advanced mode should fetch its own script');

      await send('Network.setBlockedURLs', { urls: ['https://*', ...chunks.map((path) => origin + path)] });
      await send('Page.navigate', { url: origin + '/?audit-split=blocked' });
      await waitFor(() => visible(names.error), 'translated chunk failure');
      await evaluate(`[...document.querySelectorAll('button,[role=button]')].find(button =>
        button.textContent.trim() === ${JSON.stringify(names.back)}).click()`);
      await waitFor(() => evaluate(`!!(${advanced}) && localStorage.getItem('nummo.storageMode.v1') === null`), 'return to mode choice after failed chunk');
      metrics.advancedChunkChecked = { language, chunks: chunks.length };
    }
    if (firestoreReload && !profile.mobile && verifyOffline) {
      for (const cache of ['memory', 'persistent']) {
        const url = origin + '/_audit/firestore.html?' + new URLSearchParams({ cache, id: randomUUID() });
        await send('Page.navigate', { url });
        await waitFor(() => evaluate('!!window.reloadAudit'), 'Firestore browser fixture');
        assert.equal(await evaluate('window.reloadAudit.then(audit => audit.queue())'), true);
        await send('Page.navigate', { url: 'about:blank' });
        await waitFor(() => evaluate("location.href === 'about:blank'"), 'close Firestore document');
        await send('Page.navigate', { url });
        await waitFor(() => evaluate('!!window.reloadAudit'), 'reopen Firestore without SDK state');
        const result = await evaluate('window.reloadAudit.then(audit => audit.confirmAfterReopen())');
        assert.deepEqual(result, { exists: cache === 'persistent', pending: false, description: cache === 'persistent' ? 'Audit offline' : null });
      }
      metrics.firestoreReload = { memory: 'pending write lost', persistent: 'pending write confirmed after reopening' };
    }
    return metrics;
  } finally {
    available = true;
    cdp?.close();
    child.kill();
    await closed.catch(() => {});
    rmSync(dir, { recursive: true, force: true });
  }
}
try {
  console.log(JSON.stringify({ bundles: size }));
  for (const profile of [
    { name: 'desktop', width: 1280, height: 900, cpu: 1, mobile: false },
    { name: 'mobile', width: 412, height: 915, cpu: 4, mobile: true },
  ]) {
    for (let index = 0; index < runs; index++) {
      const metrics = await run(profile, index === 0);
      console.log(JSON.stringify({ profile: profile.name, run: index + 1, ...metrics, offlineChecked: index === 0 }));
    }
  }
} finally {
  server.close();
}
