// Volume checks in a production web build, Standard mode (IndexedDB), Chromium headless with a phone viewport and CPU
// throttling. Only fictional data: a synthetic backup (scripts/generate-volume.ts) imported through the real UI into a
// fresh browser profile. No network beyond the local static server; Firebase is never initialised in Standard mode.
// node scripts/measure-volume.mjs DIST BACKUP.json [--cpu 4] [--vp 412x915] [--runs 3] [--out results.json] [--lang it] [--check-expenses]
// Figures: wall time from the tap to the state being on screen (two animation frames after it appears), long tasks
// (≥ 50 ms) in that window, rAF gaps (main-thread availability, not the compositor's frame rate), DOM nodes, JS heap.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const opt = (name, fallback) => { const index = process.argv.indexOf('--' + name); return index < 0 ? fallback : process.argv[index + 1]; };
const dist = process.argv[2];
const backup = process.argv[3] && resolve(process.argv[3]);
assert.ok(dist && backup && existsSync(backup), 'Pass a web build directory and a synthetic backup');
const [width, height] = opt('vp', '412x915').split('x').map(Number);
const cpu = Number(opt('cpu', '4'));
const runs = Number(opt('runs', '3'));
const language = opt('lang', 'it');
const profileStep = opt('profile', null);
// Top self time by function (name, file:line) of a CPU profile.
function summarize(profile) {
  const byId = new Map(profile.nodes.map((node) => [node.id, node]));
  const self = new Map();
  const dt = profile.timeDeltas; let total = 0;
  profile.samples.forEach((id, index) => { const n = byId.get(id); const f = n.callFrame; const key = `${f.functionName || '(anon)'} ${f.url.split('/').pop()}:${f.lineNumber + 1}`; self.set(key, (self.get(key) ?? 0) + (dt[index] ?? 0)); total += dt[index] ?? 0; });
  console.log('profile total ms', Math.round(total / 1000));
  for (const [key, value] of [...self].sort((a, b) => b[1] - a[1]).slice(0, 30)) console.log(String(Math.round(value / 1000)).padStart(7), key);
}
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const types = { '.js': 'text/javascript', '.html': 'text/html', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png' };
const server = createServer((req, res) => {
  let path = join(dist, new URL(req.url, 'http://x').pathname);
  if (!existsSync(path) || statSync(path).isDirectory()) path = join(dist, 'index.html');
  res.setHeader('Content-Type', types[extname(path)] ?? 'application/octet-stream');
  res.end(readFileSync(path));
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const origin = 'http://127.0.0.1:' + server.address().port;
const profile = mkdtempSync(join(tmpdir(), 'nummo-volume-chrome-'));
const child = spawn('chromium', ['--headless=new', '--no-sandbox', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run',
  '--hide-scrollbars', '--enable-precise-memory-info', '--js-flags=--expose-gc', 'about:blank'], { stdio: 'ignore' });
let socket;
const results = { dist, backup, cpu, viewport: `${width}x${height}`, language, steps: [] };
try {
  for (let i = 0; i < 100 && !existsSync(join(profile, 'DevToolsActivePort')); i++) await sleep(100);
  const port = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0];
  const tabs = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  socket = new WebSocket(tabs.find((tab) => tab.type === 'page').webSocketDebuggerUrl);
  await new Promise((done) => { socket.onopen = done; });
  let id = 0;
  const pending = new Map();
  const errors = [];
  const listeners = new Set();
  socket.onmessage = (event) => {
    const data = JSON.parse(event.data);
    if (data.id) { const p = pending.get(data.id); pending.delete(data.id); data.error ? p?.reject(new Error(JSON.stringify(data.error))) : p?.resolve(data.result); return; }
    if (data.method === 'Runtime.exceptionThrown') errors.push(data.params.exceptionDetails.exception?.description ?? data.params.exceptionDetails.text);
    for (const listener of listeners) listener(data);
  };
  const send = (method, params = {}) => new Promise((done, fail) => { const i = ++id; pending.set(i, { resolve: done, reject: fail }); socket.send(JSON.stringify({ id: i, method, params })); });
  const evaluate = async (expression) => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  };
  const waitFor = async (expression, timeout = 60000) => {
    const start = Date.now();
    while (Date.now() - start < timeout) { if (await evaluate(expression)) return; await sleep(100); }
    const shown = await evaluate(`[...document.querySelectorAll('[role=button],button,[role=tab]')].filter((n) => !n.closest('[inert]') && n.getClientRects().length).map((n) => n.getAttribute('aria-label') || n.textContent.trim()).slice(0, 40)`);
    throw new Error('Timed out waiting for ' + expression + '\nVisible buttons: ' + JSON.stringify(shown));
  };
  await send('Page.enable'); await send('Runtime.enable'); await send('Performance.enable', { timeDomain: 'threadTicks' });
  await send('Network.enable'); await send('Network.setBlockedURLs', { urls: ['https://*', 'http://*.googleapis.com/*'] });
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2.625, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  await send('Page.navigate', { url: origin + '/manifest.webmanifest' }); await sleep(300);
  await evaluate(`localStorage.setItem('nummo.storageMode.v1','standard');localStorage.setItem('nummo.preferences.v1',JSON.stringify({theme:'light',language:${JSON.stringify(language)},dashboardPeriod:'calendar-year'}));true`);

  // Page helpers, installed after every navigation: buttons by visible text or label, long tasks, frame timing.
  const helpers = `(() => {
    if (window.__nummo) return true;
    window.__long = [];
    new PerformanceObserver((list) => window.__long.push(...list.getEntries().map((e) => ({ start: e.startTime, duration: e.duration })))).observe({ type: 'longtask', buffered: true });
    const visible = (n) => !n.closest('[inert],[aria-hidden=true]') && n.getClientRects().length > 0;
    const label = (n) => (n.getAttribute('aria-label') || n.textContent || '').trim();
    window.__nummo = {
      find: (text, root = document) => [...root.querySelectorAll('[role=button],[role=tab],[role=radio],[role=menuitem],[role=option],button,a')].filter(visible).find((n) => label(n) === text || n.textContent.trim() === text),
      findStart: (text) => [...document.querySelectorAll('[role=button],[role=menuitem],button')].filter((n) => visible(n) && !(n instanceof SVGElement)).find((n) => label(n).startsWith(text) || n.textContent.trim().startsWith(text)),
      nav: (text) => [...document.querySelectorAll('[role=navigation] [role=button]')].find((n) => !n.closest('[inert]') && n.textContent === text),
      text: (text) => [...document.querySelectorAll('div,span')].filter(visible).some((n) => n.childElementCount === 0 && n.textContent.trim() === text),
      // Run a tap and wait until \`done()\` holds for two frames; returns timing of that window.
      measure: (tap, done, limit = 20000) => new Promise((resolve) => {
        const frames = []; const begin = window.__long.length; const start = performance.now(); let last = start; let seen = null; let ok = 0;
        const tick = (now) => {
          frames.push(now - last); last = now;
          if (done()) { ok++; if (seen === null) seen = performance.now() - start; } else ok = 0;
          if ((ok < 2 || now - start < seen + 300) && now - start < limit) requestAnimationFrame(tick);
          else resolve({ visibleAt: seen === null ? null : Math.round(seen), maxGap: Math.round(Math.max(...frames)), gapsOver50: frames.filter((f) => f > 50).length,
            longTasks: window.__long.slice(begin).filter((t) => t.start >= start - 5).map((t) => Math.round(t.duration)), nodes: document.getElementsByTagName('*').length,
            heapMB: Math.round(performance.memory.usedJSHeapSize / 1048576 * 10) / 10 });
        };
        requestAnimationFrame(tick); tap();
      }),
    };
    return true;
  })()`;
  const step = async (name, tap, done, extra = {}) => {
    await evaluate(helpers);
    const profiled = profileStep === name && !results.steps.some((s) => s.name === name);
    if (profiled) { await send('Profiler.enable'); await send('Profiler.setSamplingInterval', { interval: 200 }); await send('Profiler.start'); }
    const traced = opt('trace', null) === name && !results.steps.some((s) => s.name === name);
    const traceEvents = [];
    let traceDone;
    if (traced) {
      const finished = new Promise((done) => { traceDone = done; });
      const listener = (data) => { if (data.method === 'Tracing.dataCollected') traceEvents.push(...data.params.value); if (data.method === 'Tracing.tracingComplete') { listeners.delete(listener); traceDone(); } };
      listeners.add(listener); traceDone.finished = finished;
      await send('Tracing.start', { categories: 'devtools.timeline,disabled-by-default-devtools.timeline,v8,blink.user_timing', transferMode: 'ReportEvents' });
    }
    const before = await metrics();
    const result = await evaluate(`window.__nummo.measure(() => { ${tap} }, () => ${done})`);
    const after = await metrics();
    if (traced) {
      const finished = new Promise((done) => { const l = (d) => { if (d.method === 'Tracing.tracingComplete') { listeners.delete(l); done(); } }; listeners.add(l); });
      await send('Tracing.end'); await finished;
      writeFileSync(opt('trace-out', 'step.trace.json'), JSON.stringify(traceEvents));
      const main = traceEvents.filter((e) => e.ph === 'X' && e.dur);
      const totals = new Map();
      for (const e of main) totals.set(e.name, (totals.get(e.name) ?? 0) + e.dur);
      console.log('trace totals (ms, inclusive, by event name)');
      for (const [key, value] of [...totals].sort((a, b) => b[1] - a[1]).slice(0, 25)) console.log(String(Math.round(value / 1000)).padStart(7), key);
    }
    if (profiled) { const { profile } = await send('Profiler.stop'); writeFileSync(opt('profile-out', 'step.cpuprofile'), JSON.stringify(profile)); summarize(profile); }
    // CPU time by kind in the step (ms, throttled clock): script, style recalculation, layout.
    const cpuTime = Object.fromEntries(['ScriptDuration', 'RecalcStyleDuration', 'LayoutDuration', 'TaskDuration'].map((key) => [key.replace('Duration', ''), Math.round((after[key] - before[key]) * 1000)]));
    const entry = { name, ...extra, ...result, cpuTime };
    results.steps.push(entry);
    console.log(JSON.stringify(entry));
    assert.notEqual(result.visibleAt, null, `${name} must complete`);
    return entry;
  };
  const metrics = async () => Object.fromEntries((await send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
  const gc = () => evaluate('window.gc ? (gc(), true) : true');

  await send('Page.navigate', { url: origin });
  await waitFor(`!!document.querySelector('[role=navigation]')`);
  await evaluate(helpers);
  await sleep(1000);
  // Import the synthetic backup: account menu → Archiviazione e backup → Importa backup (JSON) → Unisci.
  await send('Page.setInterceptFileChooserDialog', { enabled: true });
  const chooser = new Promise((done) => { const listener = (data) => { if (data.method === 'Page.fileChooserOpened') { listeners.delete(listener); done(data.params); } }; listeners.add(listener); });
  const menuLabel = 'Menu';
  const archiveLabel = language === 'it' ? 'Archiviazione e backup' : 'Storage and backup';
  const importLabel = language === 'it' ? 'Importa backup (JSON)' : 'Import backup (JSON)';
  const mergeLabel = language === 'it' ? 'Unisci ai dati esistenti' : 'Merge with existing data';
  await waitFor(`!!(window.__nummo.find(${JSON.stringify(menuLabel)}) || document.querySelector('[aria-label^=${JSON.stringify(menuLabel)}]'))`);
  await evaluate(`(window.__nummo.find(${JSON.stringify(menuLabel)}) || document.querySelector('[aria-label^=${JSON.stringify(menuLabel)}]')).click()`);
  await waitFor(`!!window.__nummo.findStart(${JSON.stringify(archiveLabel)})`);
  await evaluate(`window.__nummo.findStart(${JSON.stringify(archiveLabel)}).click()`);
  await waitFor(`!!window.__nummo.findStart(${JSON.stringify(importLabel)})`);
  await evaluate(`window.__nummo.findStart(${JSON.stringify(importLabel)}).click()`);
  const { backendNodeId } = await Promise.race([chooser, sleep(15000).then(() => { throw new Error("No file chooser opened"); })]);
  await send('DOM.setFileInputFiles', { files: [backup], backendNodeId });
  await waitFor(`!!window.__nummo.findStart(${JSON.stringify(mergeLabel)})`, 120000);
  await send('Emulation.setCPUThrottlingRate', { rate: cpu });
  const done = language === 'it' ? 'Importazione completata.' : 'Import completed.';
  await step('import-merge', `window.__nummo.findStart(${JSON.stringify(mergeLabel)}).click()`, `window.__nummo.text(${JSON.stringify(done)})`);
  await send('Emulation.setCPUThrottlingRate', { rate: 1 });
  await sleep(1500);

  const labels = language === 'it' ? { list: 'Uscite', dashboard: 'Analisi', funds: 'Fondi', lists: 'Liste', expense: 'Nuova spesa', other: 'Altre categorie', save: 'Salva' }
    : { list: 'Outgoings', dashboard: 'Analysis', funds: 'Funds', lists: 'Lists', expense: 'New expense', other: 'Other categories', save: 'Save' };
  for (let run = 0; run < runs; run++) {
    // Reload with data in IndexedDB (bundle in the HTTP cache): until the form's Save button is enabled.
    await send('Emulation.setCPUThrottlingRate', { rate: cpu });
    const start = Date.now();
    await send('Page.reload');
    await waitFor(`!!document.querySelector('[role=navigation]') && [...document.querySelectorAll('[role=navigation] [role=button]')].some((n) => !n.closest('[inert]'))`);
    await evaluate(helpers);
    await waitFor(`!!window.__nummo.nav(${JSON.stringify(labels.list)})`);
    const reload = { name: 'reload-to-nav', run, visibleAt: Date.now() - start, nodes: await evaluate('document.getElementsByTagName("*").length') };
    results.steps.push(reload); console.log(JSON.stringify(reload));
    await sleep(2500); await gc();
    for (const section of ['list', 'dashboard', 'funds', 'lists']) {
      await step(`open-${section}`, `window.__nummo.nav(${JSON.stringify(labels[section])}).click()`,
        `document.querySelector('[role=navigation] [aria-current=page]')?.textContent === ${JSON.stringify(labels[section])}`, { run });
      await sleep(600);
    }
    // Analisi → «Altre categorie» (legend row), the screen from the report.
    await evaluate(`window.__nummo.nav(${JSON.stringify(labels.dashboard)}).click()`); await sleep(1200);
    const hasOther = await evaluate(`!!window.__nummo.findStart(${JSON.stringify(labels.other)})`);
    if (hasOther) {
      // The legend row selects «Altre»; «Mostra transazioni» under the donut opens the list.
      await evaluate(`window.__nummo.findStart(${JSON.stringify(labels.other)}).click()`); await sleep(800);
      const show = language === 'it' ? 'Mostra transazioni' : 'View transactions';
      await waitFor(`!!window.__nummo.findStart(${JSON.stringify(show)})`);
      await step('open-other-categories', `window.__nummo.findStart(${JSON.stringify(show)}).click()`,
        `[...document.querySelectorAll('[role=dialog]')].some((d) => d.textContent.includes(${JSON.stringify(language === 'it' ? 'transazioni' : 'transactions')}))`, { run });
      // Two speeds: a quick fling (100 px per frame, ~6000 px/s) and a stress run (600 px per frame), 2 s each.
      for (const speed of [100, 600]) {
        const scroll = await evaluate(`new Promise((resolve) => {
          const area = [...document.querySelectorAll('[role=dialog] *')].find((n) => n.scrollHeight > n.clientHeight + 50 && getComputedStyle(n).overflowY !== 'visible');
          if (!area) { resolve(null); return; }
          area.scrollTop = 0;
          const frames = []; let last = performance.now(); const start = last; const begin = window.__long.length;
          const tick = (now) => { frames.push(now - last); last = now; area.scrollTop += ${speed}; if (now - start < 2000 && area.scrollTop + area.clientHeight < area.scrollHeight) requestAnimationFrame(tick);
            else resolve({ frames: frames.length, maxGap: Math.round(Math.max(...frames)), gapsOver50: frames.filter((f) => f > 50).length, p95: Math.round([...frames].sort((a, b) => a - b)[Math.floor(frames.length * 0.95)]), scrolled: area.scrollTop, height: area.scrollHeight,
              longTasks: window.__long.slice(begin).map((t) => Math.round(t.duration)), nodes: document.getElementsByTagName('*').length }); };
          requestAnimationFrame(tick);
        })`);
        const entry = { name: `scroll-other-categories-${speed}`, run, ...scroll };
        results.steps.push(entry); console.log(JSON.stringify(entry));
        await sleep(300);
      }
      // Screenshots (only with --shots DIR, first run): top of the list, the middle and the end.
      const shots = opt('shots', null);
      if (shots && run === 0) {
        for (const [where, position] of [['top', 0], ['middle', 0.5], ['end', 1]]) {
          await evaluate(`(() => { const area = [...document.querySelectorAll('[role=dialog] *')].find((n) => n.scrollHeight > n.clientHeight + 50 && getComputedStyle(n).overflowY !== 'visible'); if (area) area.scrollTop = (area.scrollHeight - area.clientHeight) * ${position}; return true; })()`);
          await sleep(700);
          const { data } = await send('Page.captureScreenshot', { format: 'png' });
          writeFileSync(join(shots, `other-${width}-${language}-${where}.png`), Buffer.from(data, 'base64'));
        }
      }
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await sleep(800);
    }
    await send('Emulation.setCPUThrottlingRate', { rate: 1 });
    await gc();
    const heap = { name: 'heap-after-run', run, heapMB: await evaluate('Math.round(performance.memory.usedJSHeapSize/1048576*10)/10'), nodes: await evaluate('document.getElementsByTagName("*").length') };
    results.steps.push(heap); console.log(JSON.stringify(heap));
  }
  if (process.argv.includes('--check-expenses')) {
    const jumpEnd = language === 'it' ? 'Vai alla fine' : 'Go to the end';
    const jumpStart = language === 'it' ? "Torna all'inizio" : 'Back to the start';
    const more = language === 'it' ? 'Mostra altre spese' : 'Show more expenses';
    const search = language === 'it' ? 'Cerca per nome' : 'Search by name';
    await evaluate(`window.__nummo.nav(${JSON.stringify(labels.list)}).click()`);
    const cards = '[id^="expense-card-"]';
    await waitFor(`!!document.querySelector(${JSON.stringify(cards)})`);
    const rowButtons = `[...document.querySelectorAll(${JSON.stringify(cards)})].map(row => row.querySelector('[role=button],button'))`;
    const scroller = `(() => {
      for (let node = document.querySelector(${JSON.stringify(cards)})?.parentElement; node; node = node.parentElement) {
        if (['scroll','auto'].includes(getComputedStyle(node).overflowY)) return node;
      }
    })()`;
    await evaluate(`${scroller}.scrollTop = 0`);
    await waitFor(`!!window.__nummo.find(${JSON.stringify(more)}) && !window.__nummo.find(${JSON.stringify(jumpEnd)})`);
    const first = await evaluate(`document.querySelector(${JSON.stringify(cards)}).id`);
    const topRows = await evaluate(`document.querySelectorAll(${JSON.stringify(cards)}).length`);
    assert.ok(topRows < 50, 'The initial page should render fewer than 50 expense cards');
    if (width < 1024) {
      await evaluate(`(() => {
        const node = ${scroller};
        const mark = node.querySelector('[data-list-jump-threshold]');
        node.scrollTop += mark.getBoundingClientRect().bottom - node.getBoundingClientRect().top + 30;
      })()`);
      await waitFor(`!!window.__nummo.find(${JSON.stringify(jumpEnd)})`);
      await evaluate(`window.__nummo.find(${JSON.stringify(jumpEnd)}).click()`);
      await waitFor(`!!window.__nummo.find(${JSON.stringify(jumpStart)}) && !document.getElementById(${JSON.stringify(first)})`);
    } else {
      await evaluate(`${scroller}.scrollTop = ${scroller}.scrollHeight`);
      await waitFor(`!document.getElementById(${JSON.stringify(first)})`);
      assert.equal(await evaluate(`!!window.__nummo.find(${JSON.stringify(jumpEnd)}) || !!window.__nummo.find(${JSON.stringify(jumpStart)})`), false);
    }
    const selected = await evaluate(`(() => {
      const node = ${scroller};
      const frame = node.getBoundingClientRect();
      const button = (${rowButtons}).find(e => {
        const r = e?.getBoundingClientRect();
        return r && r.top >= frame.top + 70 && r.bottom <= frame.bottom - 70;
      });
      const id = button?.closest(${JSON.stringify(cards)}).id;
      button?.focus({ preventScroll: true });
      button?.click();
      return id;
    })()`);
    assert.ok(selected, 'A visible expense can open its detail at the end of the list');
    await waitFor(`!!document.querySelector('[role=dialog]')`);
    await evaluate('window.nummoBack()');
    await waitFor(`!document.querySelector('[role=dialog]') && document.activeElement?.closest(${JSON.stringify(cards)})?.id === ${JSON.stringify(selected)}`);
    await evaluate(`window.__nummo.find(${JSON.stringify(more)}).click()`);
    await waitFor(`document.body.textContent.includes(${JSON.stringify(language === 'it' ? 'Mostrate 100 di' : 'Showing 100 of')})`);
    assert.ok(await evaluate(`document.querySelectorAll(${JSON.stringify(cards)}).length`) < 50);
    await evaluate(`(() => { ${scroller}.scrollTop = 0; [...document.querySelectorAll('input')].find(node => node.getAttribute('aria-label') === ${JSON.stringify(search)}).focus(); })()`);
    await send('Input.insertText', { text: 'Visita' });
    await waitFor(`document.querySelector('[role=list] > [role=heading]')?.textContent && (${rowButtons})[0]?.textContent.includes('Visita')`);
    console.log(JSON.stringify({ name: 'expense-window-checked', width, language, topRows }));
  }
  results.errors = errors;
  if (errors.length) console.log('Page errors:', errors.slice(0, 5));
  const out = opt('out', null);
  if (out) writeFileSync(out, JSON.stringify(results, null, 2));
} finally {
  socket?.close(); child.kill(); server.close();
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* profile in use */ }
}
