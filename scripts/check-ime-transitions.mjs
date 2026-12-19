// Manual check of the Android keyboard transitions (app 1.0.0, docs/android-tastiera.md; never part of `npm run check`).
// Serves a demo export in Standard mode, simulates the app's bridge (user agent `NummoBridge/1`, `prompt` protocol) and opens
// the full-screen editor «Nuova lista», plus a probe layer anchored to the bottom with `data-ime-lift` (the attribute of
// ScreenLayer sheets). The keyboard is then played as the app plays it, at its curve and duration:
// - `transitions` (1.0.0): the page opts in, the app sends the keyboard's target and the start of its animation, the WebView
//   shrinks once when the keyboard is up and grows once (after the page has been told) when it starts closing;
// - `legacy` (0.3.35 and pages without the opt-in): the WebView shrinks and grows at every frame of the animation.
// For each mode it prints, frame by frame, the visible height, the bottom of the probe with the lift applied and the top of
// the editor's actions; it checks that the probe rides on the keyboard (only up, then only down, ending on the keyboard and at
// the bottom), that the actions never move, and reports layouts, style recalculations and
// frame intervals from CDP. Requires `chromium` in PATH. A real keyboard and a real WebView are not reproduced: confirm on a
// device (Perfetto, chrome://inspect).
//
// npm run build:demo && node scripts/check-ime-transitions.mjs dist-demo [--vp 390x844] [--keyboard 330] [--cpu 4]
//   [--mode both|transitions|legacy] [--lang it|en] [--verbose]
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { openChromium, serveBuild } from './chromium.mjs';

const opt = (name, fallback) => { const index = process.argv.indexOf('--' + name); return index < 0 ? fallback : process.argv[index + 1]; };
const dist = process.argv[2];
assert.ok(dist && existsSync(join(dist, 'index.html')), 'Pass a demo web export (npm run build:demo → dist-demo)');
const [width, height] = opt('vp', '390x844').split('x').map(Number);
const keyboard = Number(opt('keyboard', '330'));
const cpu = Number(opt('cpu', '4'));
const language = opt('lang', 'it');
const modes = opt('mode', 'both') === 'both' ? ['legacy', 'transitions'] : [opt('mode', 'both')];
const verbose = process.argv.includes('--verbose');
assert.ok(modes.every((mode) => mode === 'legacy' || mode === 'transitions'), '--mode both|transitions|legacy');
const openMs = 285;
const closeMs = 250;
const labels = language === 'it' ? { section: 'Liste', create: 'Nuova lista' } : { section: 'Lists', create: 'New list' };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Android's keyboard curve, PathInterpolator(0.2, 0, 0, 1): what the app samples into linear().
function bezier(x1, y1, x2, y2) {
  const at = (a, b, t) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  return (x) => {
    let lo = 0, hi = 1;
    for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (at(x1, x2, mid) < x) lo = mid; else hi = mid; }
    return at(y1, y2, (lo + hi) / 2);
  };
}
const curve = bezier(0.2, 0, 0, 1);
const easing = `linear(${Array.from({ length: 25 }, (_, i) => curve(i / 24).toFixed(4)).join(',')})`;

const bridge = (transitions) => `(() => {
  window.__bridge = [];
  const values = { viewportHeight: ${height}, topInset: 24, bottomInset: 24, navigationInset: 24 };
  window.prompt = (message) => {
    if (!String(message).startsWith('nummo-bridge-v1:')) return null;
    const [method] = JSON.parse(String(message).slice('nummo-bridge-v1:'.length));
    window.__bridge.push(method);
    if (method === 'imeTransitions') return ${transitions} ? '{"value":true}' : null;
    return JSON.stringify({ value: method in values ? values[method] : null });
  };
})()`;

const summary = [];
const { origin, close: closeServer } = await serveBuild(dist);
let browser;
try {
  for (const mode of modes) {
    browser = await openChromium(['--hide-scrollbars']);
    const { send } = browser;
    const errors = [];
    browser.on((data) => {
      if (data.method === 'Runtime.exceptionThrown') errors.push(data.params.exceptionDetails.text);
      else if (data.method === 'Runtime.consoleAPICalled' && data.params.type === 'error') errors.push(data.params.args.map((arg) => arg.value ?? arg.description).join(' '));
    });
    const evaluate = async (expression) => {
      const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
      return result.result.value;
    };
    const viewport = (h) => send('Emulation.setDeviceMetricsOverride', { width, height: h, deviceScaleFactor: 3, mobile: true });
    const metrics = async () => Object.fromEntries((await send('Performance.getMetrics')).metrics.map(({ name, value }) => [name, value]));
    const transitions = mode === 'transitions';

    await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable'); await send('Performance.enable');
    const { userAgent } = await send('Browser.getVersion');
    await send('Network.setUserAgentOverride', { userAgent: `${userAgent.replace('Headless', '')} NummoBridge/1` });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: bridge(transitions) });
    await send('Network.setBlockedURLs', { urls: ['https://*'] });
    await viewport(height);
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
    await send('Page.navigate', { url: origin + '/manifest.webmanifest' }); await sleep(400);
    await evaluate(`localStorage.setItem('nummo.storageMode.v1', 'standard'); localStorage.setItem('nummo.preferences.v1', JSON.stringify({ theme: 'dark', language: ${JSON.stringify(language)} })); true`);
    await send('Page.navigate', { url: origin });
    const ready = `[...document.querySelectorAll('[role=navigation] [role=button]')].length > 0`;
    for (let i = 0; i < 80 && !(await evaluate(ready)); i++) await sleep(250);
    assert.ok(await evaluate(ready), 'The app did not start');
    await evaluate(`window.nummoAndroidInsets(24, 24, ${height}, 24, 0); true`);
    await sleep(800);
    assert.equal(await evaluate(`window.__bridge.includes('imeTransitions')`), true, 'The page should ask for the transitions');
    await evaluate(`[...document.querySelectorAll('[role=navigation] [role=button]')].find((n) =>
      n.textContent === ${JSON.stringify(labels.section)} || n.getAttribute('aria-label') === ${JSON.stringify(labels.section)}).click(); true`);
    await sleep(800);
    await evaluate(`[...document.querySelectorAll('[role=button]')].find((n) =>
      n.textContent === ${JSON.stringify(labels.create)} || n.getAttribute('aria-label') === ${JSON.stringify(labels.create)}).click(); true`);
    await sleep(1200);
    assert.ok(await evaluate(`Boolean([...document.querySelectorAll('[role=dialog]')].at(-1)?.querySelector('[data-form-actions]'))`), '«Nuova lista» did not open');
    await evaluate(`(() => {
      const probe = document.createElement('div');
      probe.dataset.imeLift = 'true';
      probe.id = 'ime-probe';
      Object.assign(probe.style, { position: 'fixed', left: '0', right: '0', bottom: '0', height: '40px', pointerEvents: 'none' });
      document.body.appendChild(probe);
      return true;
    })()`);
    if (cpu > 1) await send('Emulation.setCPUThrottlingRate', { rate: cpu });
    await sleep(300);

    // Every frame: visible height, bottom of the sheet as painted (lift included) and the lift.
    await evaluate(`(() => {
      window.__frames = [];
      const start = performance.now();
      const tick = (now) => {
        const sheet = document.getElementById('ime-probe').getBoundingClientRect();
        const actions = [...document.querySelectorAll('[role=dialog]')].at(-1)?.querySelector('[data-form-actions]')?.getBoundingClientRect();
        window.__frames.push({ t: Math.round(now - start), now, viewport: innerHeight, sheet: Math.round(sheet.bottom), actions: actions ? Math.round(actions.top) : null,
          lift: getComputedStyle(document.documentElement).getPropertyValue('--nummo-ime-lift') || '-' });
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    })()`);
    const before = await metrics();
    const startedAt = await evaluate('performance.now()');

    // Opening.
    if (transitions) {
      await evaluate(`window.nummoAndroidInsets(24, 24, ${height}, 24, ${keyboard}); window.nummoAndroidIme(0, ${keyboard}, 0, ${openMs}, ${JSON.stringify(easing)}); true`);
      await sleep(openMs);
      await evaluate(`window.nummoAndroidImeEnd(); true`);
      await viewport(height - keyboard);
    } else {
      await evaluate(`window.nummoAndroidInsets(24, 24, ${height}, 24, ${keyboard}); true`);
      const t0 = Date.now();
      for (let elapsed = 0; elapsed < openMs; elapsed = Date.now() - t0) { await viewport(height - Math.round(keyboard * curve(elapsed / openMs))); await sleep(8); }
      await viewport(height - keyboard);
    }
    await sleep(500);
    const openedAt = await evaluate('performance.now()');
    // Closing.
    if (transitions) {
      await evaluate(`window.nummoAndroidInsets(24, 24, ${height}, 24, 0); window.nummoAndroidIme(${keyboard}, 0, ${keyboard}, ${closeMs}, ${JSON.stringify(easing)}); true`);
      await viewport(height);
      await sleep(closeMs);
      await evaluate(`window.nummoAndroidImeEnd(); true`);
    } else {
      await evaluate(`window.nummoAndroidInsets(24, 24, ${height}, 24, 0); true`);
      const t0 = Date.now();
      for (let elapsed = 0; elapsed < closeMs; elapsed = Date.now() - t0) { await viewport(height - keyboard + Math.round(keyboard * curve(elapsed / closeMs))); await sleep(8); }
      await viewport(height);
    }
    await sleep(800);
    const after = await metrics();
    const frames = await evaluate('window.__frames');
    if (cpu > 1) await send('Emulation.setCPUThrottlingRate', { rate: 1 });

    const during = frames.filter((frame) => frame.now >= startedAt && frame.now <= startedAt + openMs + 500 + closeMs + 400);
    const intervals = during.slice(1).map((frame, i) => frame.now - during[i].now);
    const sorted = [...intervals].sort((a, b) => a - b);
    const p95 = sorted[Math.floor(sorted.length * 0.95)] ?? 0;
    // The painted bottom of the sheet: from the bottom of the screen up to the keyboard's top, back down; no frame may move it
    // more than a keyboard's step between frames, and none may leave it under the keyboard once it has arrived.
    const opening = during.filter((frame) => frame.now < openedAt);
    const closing = during.filter((frame) => frame.now >= openedAt);
    const settledOpen = opening.at(-1)?.sheet;
    const steps = during.slice(1).map((frame, i) => Math.abs((frame.sheet ?? 0) - (during[i].sheet ?? 0)));
    const maxStep = Math.max(0, ...steps);
    if (verbose) for (const frame of during) console.log(JSON.stringify({ t: frame.t, viewport: frame.viewport, sheet: frame.sheet, actions: frame.actions, lift: frame.lift }));
    assert.equal(settledOpen, height - keyboard, `${mode}: the open sheet should end on the keyboard`);
    assert.equal(closing.at(-1)?.sheet, height, `${mode}: the closed sheet should end at the bottom`);
    assert.ok(opening.every((frame, i) => i === 0 || frame.sheet <= opening[i - 1].sheet + 1), `${mode}: opening, the sheet should only rise`);
    assert.ok(closing.every((frame, i) => i === 0 || frame.sheet >= closing[i - 1].sheet - 1), `${mode}: closing, the sheet should only go down`);
    assert.equal(new Set(during.map((frame) => frame.actions)).size, 1, `${mode}: the editor's actions should never move`);
    assert.deepEqual(errors, [], `${mode}: page errors`);
    summary.push({
      mode, frames: during.length, 'frame p95 (ms)': Math.round(p95), 'frames > 33 ms': intervals.filter((v) => v > 33.4).length,
      'max probe step (px)': maxStep, layouts: after.LayoutCount - before.LayoutCount, 'style recalcs': after.RecalcStyleCount - before.RecalcStyleCount,
      'layout ms': Math.round((after.LayoutDuration - before.LayoutDuration) * 1000), 'style ms': Math.round((after.RecalcStyleDuration - before.RecalcStyleDuration) * 1000),
      'script ms': Math.round((after.ScriptDuration - before.ScriptDuration) * 1000), 'task ms': Math.round((after.TaskDuration - before.TaskDuration) * 1000),
    });
    await browser.close();
    browser = null;
  }
  console.log(`Keyboard ${keyboard} px on ${width}×${height}, CPU ×${cpu}, open ${openMs} ms, close ${closeMs} ms (one open and close each).`);
  console.table(summary);
} finally {
  await browser?.close();
  await closeServer();
}
