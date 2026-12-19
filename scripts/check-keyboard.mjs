// Manual check of the virtual keyboard transition (never part of `npm run check`). Serves a demo export in Standard
// mode (IndexedDB, no account, external network blocked), simulates the keyboard as Chrome Android does with
// interactive-widget=resizes-content (the viewport shrinks) and prints the layout of every animation frame: viewport,
// #root, page scroller (height and scrollTop), navigation bar, focused field. A correct transition goes from the
// state before to the final state in one frame; an intermediate frame (scroller still short of the hidden bar's room,
// field cut, empty strip on closing) is the glitch fixed on 21 November (see useVirtualKeyboard in AppShell).
// Requires `chromium` in PATH. A real keyboard (its animation, iOS) is not reproduced: confirm on a device.
// --ios: Safari's model instead (no interactive-widget support there): the layout viewport keeps its height, only a
// stand-in `window.visualViewport` shrinks and pans down (offsetTop) as far as Safari would to show the field above the
// keyboard. Each frame then also reports the pan (`top`), the top of #root (`rootTop`) and whether #root covers exactly
// the visible area (`fit`): a top bar out of view or an empty strip above the keyboard shows as fit=false.
//
// npm run build:demo && node scripts/check-keyboard.mjs dist-demo [--field top|low|dialog|fund] [--keyboard 330]
//   [--vp 390x844] [--cpu 4] [--steps 1] [--switch] [--cycles 1] [--ios|--webview|--hardware] [--lang it|en] [--out DIR]
// --field: first or lowest visible field of Nuova spesa, or the name in Nuova lista (dialog) or Nuovo fondo (fund).
// --steps N: open and close in N viewport steps. --switch: change fields and simulate a change in keyboard height.
import assert from 'node:assert/strict';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { openChromium, serveBuild } from './chromium.mjs';
const opt = (name, fallback) => { const index = process.argv.indexOf('--' + name); return index < 0 ? fallback : process.argv[index + 1]; };
const dist = process.argv[2];
assert.ok(dist && existsSync(join(dist, 'index.html')), 'Pass a demo web export (npm run build:demo → dist-demo)');
const field = opt('field', 'low');
assert.ok(['top', 'low', 'dialog', 'fund'].includes(field), '--field top|low|dialog|fund');
const editor = field === 'dialog' || field === 'fund';
const [width, height] = opt('vp', '390x844').split('x').map(Number);
const keyboard = Number(opt('keyboard', '330'));
const cpu = Number(opt('cpu', '1'));
const cycles = Number(opt('cycles', '1'));
const switching = process.argv.includes('--switch');
const ios = process.argv.includes('--ios');
const webview = process.argv.includes('--webview');
const hardware = process.argv.includes('--hardware');
const language = opt('lang', 'it');
assert.ok(['it', 'en'].includes(language) && [ios, webview, hardware].filter(Boolean).length <= 1);
const labels = language === 'it'
  ? { save: 'Salva spesa', section: field === 'fund' ? 'Fondi' : 'Liste', create: field === 'fund' ? 'Nuovo fondo' : 'Nuova lista' }
  : { save: 'Save expense', section: field === 'fund' ? 'Funds' : 'Lists', create: field === 'fund' ? 'New fund' : 'New list' };
const steps = Number(opt('steps', '1'));
const out = opt('out', null);
assert.ok(width > 0 && height > keyboard && keyboard > 0 && cpu >= 1 && cycles >= 1 && Number.isInteger(steps) && steps >= 1);
const mobile = width < 600;
assert.ok(!hardware || !mobile, '--hardware needs a tablet or desktop viewport');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const { origin, close: closeServer } = await serveBuild(dist);
let browser;
try {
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
  const viewport = (h) => send('Emulation.setDeviceMetricsOverride', { width, height: h, deviceScaleFactor: mobile ? 3 : 1, mobile });
  const touch = (type, x, y) => send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1, radiusX: 2, radiusY: 2, force: 1 }] });
  const tap = async ({ x, y }) => {
    if (hardware) {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
      return;
    }
    await touch('touchStart', x, y); await sleep(60); await touch('touchEnd', x, y);
  };
  const mark = (label) => evaluate(`window.__frames.push({ mark: ${JSON.stringify(label)} }); true`);

  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
  // --ios: a visual viewport the script moves (window.__vv.set(height, offsetTop)), firing resize and scroll as Safari does.
  if (ios) await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    const vv = new EventTarget();
    let height = null, top = 0;
    for (const [name, get] of Object.entries({ height: () => height ?? innerHeight, width: () => innerWidth, offsetTop: () => top,
      offsetLeft: () => 0, pageTop: () => top, pageLeft: () => 0, scale: () => 1 })) Object.defineProperty(vv, name, { get });
    window.__vv = { set(nextHeight, nextTop) {
      const resized = nextHeight !== (height ?? innerHeight), moved = nextTop !== top;
      height = nextHeight; top = nextTop;
      if (resized) vv.dispatchEvent(new Event('resize'));
      if (moved) vv.dispatchEvent(new Event('scroll'));
    } };
    Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => vv });
  })()` });
  await send('Network.setBlockedURLs', { urls: ['https://*'] });
  await viewport(height);
  if (!hardware) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  if (cpu > 1) await send('Emulation.setCPUThrottlingRate', { rate: cpu });
  await send('Page.navigate', { url: origin + '/manifest.webmanifest' }); await sleep(400);
  await evaluate(`localStorage.setItem('nummo.storageMode.v1', 'standard'); localStorage.setItem('nummo.preferences.v1', JSON.stringify({ theme: 'dark', language: ${JSON.stringify(language)} })); true`);
  await send('Page.navigate', { url: origin });
  const ready = `[...document.querySelectorAll('[role=button]')].some((n) => n.textContent === ${JSON.stringify(labels.save)})`;
  for (let i = 0; i < 80 && !(await evaluate(ready)); i++) await sleep(250);
  assert.ok(await evaluate(ready), 'Expense form did not open');
  if (webview) await evaluate(`window.nummoAndroidInsets(24, 24, ${height}, 24); true`);
  await sleep(1500);
  if (editor) {
    await evaluate(`[...document.querySelectorAll('[role=navigation] [role=button]')].find((n) =>
      n.textContent === ${JSON.stringify(labels.section)} || n.getAttribute('aria-label') === ${JSON.stringify(labels.section)}).click(); true`); await sleep(800);
    const create = `[...document.querySelectorAll('[role=button]')].find((n) =>
      n.textContent === ${JSON.stringify(labels.create)} || n.getAttribute('aria-label') === ${JSON.stringify(labels.create)})`;
    const trigger = await evaluate(`(() => {
      const { x, y, width, height } = (${create}).getBoundingClientRect();
      return { x: x + width / 2, y: y + height / 2 };
    })()`);
    await tap(trigger);
    if (field === 'dialog' && mobile && !webview) {
      await sleep(200);
      assert.equal(await evaluate(`getComputedStyle(document.activeElement.closest('[role=dialog]')
        .querySelector('[data-form-actions]')).visibility`), 'visible', 'Autofocus should keep actions available before the first resize');
    }
    // Let the simulated touch anticipation expire before starting the keyboard trace.
    await sleep(850);
    await evaluate(`document.activeElement?.blur?.(); true`); await sleep(200);
  }
  await evaluate(`window.__long = []; new PerformanceObserver((list) => window.__long.push(...list.getEntries().map((e) => Math.round(e.duration)))).observe({ type: 'longtask' }); true`);
  // Read in requestAnimationFrame: the layout the frame is about to paint.
  await evaluate(`(() => {
    window.__frames = [];
    const mobile = ${mobile};
    const start = performance.now();
    const scroller = document.querySelector('[data-page-scroll]');
    const tick = (now) => {
      const nav = document.querySelector('[role=navigation]');
      let bar = nav;
      while (bar?.parentElement && !bar.style?.paddingBottom) bar = bar.parentElement;
      const style = mobile && bar ? getComputedStyle(bar) : null;
      const active = document.activeElement !== document.body ? document.activeElement?.getBoundingClientRect() : null;
      const box = document.querySelector('#root').getBoundingClientRect();
      const scope = ${editor} ? [...document.querySelectorAll('[role=dialog]')].at(-1) : scroller;
      const actions = scope?.querySelector('[data-form-actions]');
      const actionStyle = actions ? getComputedStyle(actions) : null;
      const actionTop = actionStyle && actionStyle.visibility !== 'hidden' && actionStyle.display !== 'none'
        ? Math.round(actions.getBoundingClientRect().top) : null;
      const pan = ${ios} ? { top: Math.round(visualViewport.offsetTop), rootTop: Math.round(box.top),
        fit: Math.abs(box.top - visualViewport.offsetTop) < 1 && Math.abs(box.height - visualViewport.height) < 1 } : {};
      window.__frames.push({ t: Math.round(now - start), viewport: Math.round(visualViewport.height), root: Math.round(box.height), ...pan,
        scroller: scroller?.clientHeight, scrollTop: Math.round(scroller?.scrollTop ?? 0),
        bar: style ? style.display + '/' + style.opacity + '/' + Math.round(bar.getBoundingClientRect().height) : '-',
        field: active ? Math.round(active.top) + '..' + Math.round(active.bottom) : '-', actionTop });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  })()`);
  const fieldAt = (which, bottomMargin = 100) => evaluate(`(() => {
    const scope = ${editor} ? [...document.querySelectorAll('[role=dialog]')].at(-1) : document;
    const fields = [...scope.querySelectorAll('input, textarea')].filter((e) => !e.readOnly && e.offsetParent && e !== document.activeElement)
      .filter((e) => {
        const r = e.getBoundingClientRect();
        return r.top > 60 && r.bottom < document.querySelector('#root').getBoundingClientRect().bottom - ${bottomMargin};
      });
    const element = ${JSON.stringify(which)} === 'low' ? fields.sort((a, b) => b.getBoundingClientRect().top - a.getBoundingClientRect().top)[0] : fields[0];
    if (!element) return null;
    const r = element.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  })()`);

  for (let cycle = 0; cycle < cycles; cycle++) {
    if (cycle) await mark(`cycle ${cycle + 1}`);
    const target = await fieldAt(field);
    assert.ok(target, 'No text field found for --field ' + field);
    await mark('touch on the field'); await tap(target); await sleep(150);
    await mark(`keyboard opens (viewport ${height - keyboard}${steps > 1 ? `, ${steps} steps` : ''})`);
    // --steps: the viewport shrinks in steps one frame apart, as iOS reports its keyboard animation (and some Android
    // keyboards their suggestion strip): the focused field must stay in view after the last one, not only the first.
    if (ios) {
      // Safari pans just enough to show the focused field (its layout position, before any resize) above the keyboard.
      const bottom = await evaluate(`document.activeElement?.getBoundingClientRect().bottom ?? 0`);
      const pan = Math.max(0, Math.min(keyboard, Math.round(bottom + 16 - (height - keyboard))));
      for (let step = 1; step <= steps; step++) {
        await evaluate(`window.__vv.set(${height - Math.round(keyboard * step / steps)}, ${step === steps ? pan : 0}); true`);
        if (step < steps) await sleep(17);
      }
    } else for (let step = 1; step <= steps; step++) { await viewport(height - Math.round(keyboard * step / steps)); if (step < steps) await sleep(17); }
    await sleep(700);
    assert.ok(await evaluate(`(() => {
      const field = document.activeElement?.getBoundingClientRect();
      const viewport = document.querySelector('#root').getBoundingClientRect();
      return field && field.height > 0 && field.top >= viewport.top && field.bottom <= viewport.bottom;
    })()`), 'The focused field should fit in the reduced viewport');
    assert.ok(await evaluate(`(() => {
      const scope = ${editor} ? [...document.querySelectorAll('[role=dialog]')].at(-1) : document.querySelector('[data-page-scroll]');
      const actions = scope?.querySelector('[data-form-actions]');
      if (!actions || getComputedStyle(actions).visibility !== 'visible' || getComputedStyle(actions).display === 'none') return false;
      const scroll = actions.closest('[data-screen-scroll], [data-page-scroll]');
      if (!scroll) return false;
      const previous = scroll.scrollTop;
      scroll.scrollTop = scroll.scrollHeight;
      const rect = actions.getBoundingClientRect();
      const bounds = scroll.getBoundingClientRect();
      const reachable = rect.top >= bounds.top - 1 && rect.bottom <= bounds.bottom + 1;
      scroll.scrollTop = previous;
      return reachable;
    })()`), 'All form actions should be reachable by scrolling with the keyboard open');
    if (switching) {
      for (const which of ['top', 'low']) {
        const next = await fieldAt(which, 12);
        if (!next) continue;
        await mark(`switch to the ${which} field`); await tap(next); await sleep(300);
      }
      const current = height - keyboard;
      const shorter = current - Math.min(32, Math.floor(current / 10));
      await mark('keyboard height changes while typing');
      if (ios) await evaluate(`window.__vv.set(${shorter}, visualViewport.offsetTop); true`); else await viewport(shorter);
      await sleep(200);
      if (ios) await evaluate(`window.__vv.set(${current}, visualViewport.offsetTop); true`); else await viewport(current);
      await sleep(200);
    }
    if (cycle % 2 === 0) {
      await mark('blur'); await evaluate('document.activeElement?.blur?.(); true'); await sleep(120);
    }
    await mark(`keyboard closes (viewport ${height})`);
    for (let step = steps - 1; step >= 0; step--) {
      const recoveredHeight = height - Math.round(keyboard * step / steps);
      if (ios) await evaluate(`window.__vv.set(${recoveredHeight}, 0); true`); else await viewport(recoveredHeight);
      if (step > 0) await sleep(17);
    }
    await sleep(700);
    await evaluate('document.activeElement?.blur?.(); true');
  }
  const frames = await evaluate('window.__frames');
  const layouts = frames.filter((frame) => !frame.mark);
  assert.equal(errors.length, 0, JSON.stringify(errors));
  assert.ok(layouts[0]?.actionTop > 0, 'Expected visible form actions before opening');
  assert.ok(layouts.some((frame) => frame.root < height && frame.field !== '-'), 'Expected a focused field in the reduced viewport');
  assert.ok(layouts.every((frame) => frame.actionTop !== null), 'Form actions must remain rendered throughout the keyboard transition');
  assert.ok(layouts.at(-1)?.actionTop > 0, 'Expected actions after closing');
  // Identical consecutive frames are printed once: every printed line is a change on screen.
  let previous = '';
  for (const frame of frames) {
    if (frame.mark) { console.log('---', frame.mark); previous = ''; continue; }
    const key = JSON.stringify({ ...frame, t: 0 });
    if (key !== previous) console.log(JSON.stringify(frame));
    previous = key;
  }
  console.log('long tasks (ms):', JSON.stringify(await evaluate('window.__long')));
  console.log('errors:', JSON.stringify(errors));
  if (out) writeFileSync(join(out, `keyboard-${field}.json`), JSON.stringify({ width, height, keyboard, cpu, frames, errors }, null, 1));
} finally {
  try { await browser?.close(); }
  finally { closeServer(); }
}
