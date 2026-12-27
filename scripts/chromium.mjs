import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

export async function listenLocal(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return { origin: 'http://127.0.0.1:' + server.address().port, close: () => server.close() };
}

const contentTypes = {
  '.js': 'text/javascript', '.html': 'text/html', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png',
};

export function serveBuild(dist) {
  const root = resolve(dist);
  return listenLocal(createServer((req, res) => {
    try {
      const path = new URL(req.url, 'http://localhost').pathname;
      const requested = resolve(root, '.' + path);
      const file = requested.startsWith(root + sep) && statSync(requested, { throwIfNoEntry: false })?.isFile()
        ? requested : join(root, 'index.html');
      const body = readFileSync(file);
      res.setHeader('Content-Type', contentTypes[extname(file)] ?? 'application/octet-stream');
      res.end(body);
    } catch {
      res.writeHead(404).end();
    }
  }));
}

function connect(url) {
  const socket = new WebSocket(url);
  const pending = new Map();
  const listeners = new Set();
  let sequence = 0;

  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.id === undefined) {
      for (const listener of listeners) listener(message);
      return;
    }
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
    listeners.clear();
  };

  return new Promise((ready, fail) => {
    const timeout = setTimeout(() => {
      fail(new Error('Timeout connecting to Chromium CDP'));
      socket.close();
    }, 15000);
    socket.onerror = () => {
      clearTimeout(timeout);
      fail(new Error('Chromium CDP connection failed'));
    };
    socket.onopen = () => {
      clearTimeout(timeout);
      ready({
        send(method, params = {}) {
          if (socket.readyState !== WebSocket.OPEN) return Promise.reject(new Error('Chromium CDP disconnected'));
          return new Promise((resolve, reject) => {
            const id = ++sequence;
            const timer = setTimeout(() => {
              pending.delete(id);
              reject(new Error('CDP timeout: ' + method));
            }, 15000);
            pending.set(id, { resolve, reject, timer });
            socket.send(JSON.stringify({ id, method, params }));
          });
        },
        on(listener) {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
        close: () => socket.close(),
        url,
      });
    };
  });
}

// `keptProfile`: a profile folder of the caller, reused and left in place (to reopen the browser on the data of a previous run).
export async function openChromium(flags = [], keptProfile = null) {
  const profile = keptProfile ?? mkdtempSync(join(tmpdir(), 'nummo-chromium-'));
  // Left by a killed browser: it would point at a port nobody listens on.
  rmSync(join(profile, 'DevToolsActivePort'), { force: true });
  const child = spawn('chromium', ['--headless=new', '--no-sandbox', '--no-first-run',
    '--remote-debugging-port=0', '--user-data-dir=' + profile, ...flags, 'about:blank'], { stdio: 'ignore' });
  const closed = once(child, 'close');
  void closed.catch(() => {});
  let cdp;

  async function close() {
    cdp?.close();
    child.kill();
    await closed.catch(() => {});
    if (!keptProfile) rmSync(profile, { recursive: true, force: true });
  }
  // The browser disappears at once, as when the system kills it: nothing is flushed or closed.
  async function kill() {
    child.kill('SIGKILL');
    await closed.catch(() => {});
    cdp?.close();
  }
  // Another tab of the same browser, with its own connection.
  async function newPage() {
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    return connect(cdp.url.replace(/[^/]+$/, targetId));
  }

  try {
    for (let attempt = 0; attempt < 100; attempt++) {
      if (child.exitCode !== null || !child.pid) throw new Error('Chromium exited before opening CDP');
      let url;
      try {
        const port = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0];
        const response = await fetch('http://127.0.0.1:' + port + '/json/list', { signal: AbortSignal.timeout(500) });
        url = (await response.json()).find((target) => target.type === 'page')?.webSocketDebuggerUrl;
      } catch { /* Chromium has not started accepting connections yet. */ }
      if (url) {
        cdp = await connect(url);
        return { send: cdp.send, on: cdp.on, close, kill, newPage };
      }
      await delay(100);
    }
    throw new Error('Timeout waiting for Chromium CDP');
  } catch (error) {
    await close();
    throw error;
  }
}
