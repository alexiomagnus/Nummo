// Page changes in a production web build, Standard mode, Chromium headless with a phone viewport and CPU throttling. Only fictional
// data, imported through the real UI into a fresh profile. Real touches (CDP), sampled at every animation frame.
// node scripts/measure-navigation.mjs DIST BACKUP.json [--cpu 4] [--vp 412x915] [--cycles 3] [--interval 1200] [--settle 8000] [--out results.json] [--profile]
// Per change: touch → new destination marked, → indicator moving, → new page on screen (its entrance starts); ms with the page under 50% opacity; script, style and layout work.
// `--settle`: ms between the reload and the first touch. The frame gaps are the main thread's, not the compositor's: smoothness on a phone is measured there (docs/avvio-prestazioni.md).
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { openChromium, serveBuild } from './chromium.mjs';

const opt = (name, fallback) => { const index = process.argv.indexOf('--' + name); return index < 0 ? fallback : process.argv[index + 1]; };
const [dist, backup] = [process.argv[2], process.argv[3] && resolve(process.argv[3])];
assert.ok(dist && backup, 'Pass a web build directory and a synthetic backup');
const [width, height] = opt('vp', '412x915').split('x').map(Number);
const cpu = Number(opt('cpu', '4')), cycles = Number(opt('cycles', '3')), interval = Number(opt('interval', '1200'));
const route = ['Analisi', 'Fondi', 'Liste', 'Uscite', 'Nuova spesa'];
const server = await serveBuild(dist);
let browser;
try {
  browser = await openChromium(['--hide-scrollbars']);
  const { send, on } = browser;
  const errors = [];
  on((data) => { if (data.method === 'Runtime.exceptionThrown') errors.push(data.params.exceptionDetails.exception?.description ?? data.params.exceptionDetails.text); });
  const evaluate = async (expression) => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  };
  const waitFor = async (expression, timeout = 60000) => {
    for (const start = Date.now(); Date.now() - start < timeout; await sleep(100)) if (await evaluate(expression)) return;
    throw new Error('Timed out waiting for ' + expression);
  };
  await send('Page.enable'); await send('Runtime.enable'); await send('Performance.enable', { timeDomain: 'threadTicks' });
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2.625, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  await send('Page.navigate', { url: server.origin + '/manifest.webmanifest' }); await sleep(300);
  await evaluate(`localStorage.setItem('nummo.storageMode.v1','standard');localStorage.setItem('nummo.preferences.v1',JSON.stringify({theme:'light',language:'it'}));true`);
  await send('Page.navigate', { url: server.origin });
  const button = (text) => `[...document.querySelectorAll('[role=button],[role=menuitem],button')].find((n) => !n.closest('[inert]') && n.getClientRects().length && ((n.getAttribute('aria-label') || '').startsWith(${JSON.stringify(text)}) || n.textContent.trim().startsWith(${JSON.stringify(text)})))`;
  const press = async (text) => { await waitFor(`!!${button(text)}`); await evaluate(`${button(text)}.click()`); };
  await waitFor(`!!document.querySelector('[role=navigation]')`); await sleep(1000);
  await send('Page.setInterceptFileChooserDialog', { enabled: true });
  const chooser = new Promise((done) => { const stop = on((data) => { if (data.method === 'Page.fileChooserOpened') { stop(); done(data.params); } }); });
  await press('Menu'); await press('Archiviazione e backup'); await press('Importa backup (JSON)');
  await send('DOM.setFileInputFiles', { files: [backup], backendNodeId: (await chooser).backendNodeId });
  await press('Unisci ai dati esistenti');
  await waitFor(`document.body.textContent.includes('Importazione completata.')`);
  await send('Emulation.setCPUThrottlingRate', { rate: cpu });
  await send('Page.reload'); await sleep(Number(opt('settle', '8000')));
  await waitFor(`!!document.querySelector('[role=navigation] [role=button]')`);

  const navigation = `document.querySelector('[role=navigation]')`;
  const target = (text) => text === 'Nuova spesa' ? `[...document.querySelectorAll('[role=button][aria-label="Nuova spesa"]')].find((n) => !n.closest('[inert]') && n.getClientRects().length)`
    : `[...${navigation}.querySelectorAll('[role=button]')].find((n) => n.textContent === ${JSON.stringify(text)})`;
  await evaluate(`window.__sample = () => {
    const main = document.querySelector('[role=main]'), nav = ${navigation};
    const indicator = [...nav.children].find((n) => getComputedStyle(n).position === 'absolute' && n.style.transform);
    const state = { start: performance.now(), touch: null, frames: [], stop: false };
    addEventListener('pointerdown', (e) => { state.touch ??= performance.now(); }, { capture: true, once: true });
    const tick = () => { if (state.stop) return;
      state.frames.push([performance.now(), nav.querySelector('[aria-current=page]')?.textContent ?? '', Number(getComputedStyle(main).opacity), indicator ? indicator.style.transform + indicator.style.opacity : '', nav.getBoundingClientRect().width]);
      requestAnimationFrame(tick); };
    requestAnimationFrame(tick); window.__state = state; return true; }; true`);
  const metrics = async () => Object.fromEntries((await send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
  const rows = [];
  const profile = process.argv.includes('--profile');
  if (profile) { await send('Profiler.enable'); await send('Profiler.setSamplingInterval', { interval: 250 }); }
  for (let cycle = 0; cycle < cycles; cycle++) for (const page of route) {
    if (profile && cycle === 1 && page === route[0]) await send('Profiler.start');
    const point = await evaluate(`(() => { const r = ${target(page)}.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    await evaluate('window.__sample()');
    const before = await metrics();
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(interval);
    const after = await metrics();
    const { touch, frames } = await evaluate('window.__state.stop = true, window.__state');
    const first = frames.findLast((f) => f[0] <= touch) ?? frames[0];
    const later = frames.filter((f) => f[0] > touch);
    const at = (test) => { const f = later.find(test); return f ? Math.round(f[0] - touch) : null; };
    let dim = 0, gap = 0;
    later.forEach((f, i) => { const length = f[0] - (later[i - 1]?.[0] ?? touch); gap = Math.max(gap, length); if (f[2] < 0.5) dim += length; });
    const work = (key, scale = 1) => Math.round((after[key] - before[key]) * scale);
    rows.push({ cycle, page, marked: at((f) => f[1] !== first[1]), indicator: at((f) => f[3] !== first[3]), shown: at((f) => f[2] < 0.999), dim: Math.round(dim), gap: Math.round(gap),
      script: work('ScriptDuration', 1000), style: work('RecalcStyleDuration', 1000), layout: work('LayoutDuration', 1000), layouts: work('LayoutCount'), task: work('TaskDuration', 1000) });
  }
  if (profile) {
    // Self time by function over every change after the first cycle.
    const { profile: result } = await send('Profiler.stop');
    const nodes = new Map(result.nodes.map((node) => [node.id, node.callFrame])), self = new Map();
    result.samples.forEach((id, i) => { const f = nodes.get(id); const key = `${f.functionName || '(anonymous)'} ${f.url.split('/').pop().slice(0, 12)}:${f.lineNumber + 1}`; self.set(key, (self.get(key) ?? 0) + result.timeDeltas[i]); });
    for (const [key, time] of [...self].sort((a, b) => b[1] - a[1]).slice(0, 30)) console.log(String(Math.round(time / 1000)).padStart(6), 'ms', key);
  }
  // The first cycle mounts the pages; the others are the everyday case.
  const median = (values) => { const v = values.filter((n) => n !== null).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : null; };
  const summary = [];
  for (const [phase, test] of [['first', (r) => r.cycle === 0], ['again', (r) => r.cycle > 0]]) for (const page of route) {
    const group = rows.filter((r) => test(r) && r.page === page);
    if (group.length) summary.push({ phase, page, ...Object.fromEntries(['marked', 'indicator', 'shown', 'dim', 'gap', 'script', 'style', 'layout', 'layouts', 'task'].map((key) => [key, median(group.map((r) => r[key]))])) });
  }
  console.table(summary);
  // Quick repeated taps: the page must follow the last one.
  await evaluate('window.__sample()');
  for (const page of ['Uscite', 'Analisi', 'Fondi', 'Liste', 'Uscite', 'Analisi', 'Liste', 'Fondi']) {
    const point = await evaluate(`(() => { const r = ${target(page)}.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] }); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(120);
  }
  await sleep(1500);
  const rapid = await evaluate(`(() => { const s = window.__state; s.stop = true; let dim = 0, total = 0; s.frames.forEach((f, i) => { const d = i ? f[0] - s.frames[i - 1][0] : 0; if (f[0] > s.touch) { total += d; if (f[2] < 0.5) dim += d; } });
    return { dim: Math.round(dim), total: Math.round(total), shown: ${navigation}.querySelector('[aria-current=page]')?.textContent, opacity: getComputedStyle(document.querySelector('[role=main]')).opacity }; })()`);
  console.log('rapid', JSON.stringify(rapid)); assert.equal(rapid.shown, 'Fondi');
  if (errors.length) console.log('Page errors:', errors.slice(0, 5));
  const out = opt('out', null);
  if (out) writeFileSync(out, JSON.stringify({ cpu, width, height, summary, rows, rapid, errors }, null, 2));
} finally { try { await browser?.close(); } finally { server.close(); } }
