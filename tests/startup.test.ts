import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import { accents, buildScheme } from '../src/theme/palette.ts';
import { applyDocumentTheme, bootThemeKey, makeBootTheme } from '../src/theme/bootTheme.ts';
import { parseSessionHint, readSessionHint, sessionHintKey, writeSessionHint } from '../src/services/sessionHint.ts';
import { initialSafeAreaMetrics } from '../src/theme/initialMetrics.ts';

// The inline boot script of public/index.html, run against a minimal fake browser.
const html = readFileSync('public/index.html', 'utf8');
const script = /<script id="nummo-boot">([\s\S]*?)<\/script>/.exec(html)?.[1] ?? '';

function boot(items: Record<string, string>, { systemDark = false, brokenStorage = false } = {}) {
  const makeTag = (content: string, media: string) => {
    const tag = { attrs: { content, media } as Record<string, string>, removed: false,
      removeAttribute(name: string) { delete tag.attrs[name]; }, setAttribute(name: string, value: string) { tag.attrs[name] = value; }, remove() { tag.removed = true; } };
    return tag;
  };
  const tags = [makeTag('#F5FBF5', '(prefers-color-scheme: light)'), makeTag('#0F1511', '(prefers-color-scheme: dark)')];
  const vars: Record<string, string> = {}; const root = { style: { setProperty: (name: string, value: string) => { vars[name] = value; }, colorScheme: '' } };
  const links: { rel?: string; href?: string; crossOrigin?: string }[] = [];
  const document = { documentElement: root, head: { querySelectorAll: () => tags, appendChild: (link: object) => { links.push(link); } }, createElement: () => ({}) };
  const localStorage = { getItem: (key: string) => { if (brokenStorage) throw new Error('denied'); return items[key] ?? null; } };
  runInNewContext(script, { document, localStorage, matchMedia: () => ({ matches: systemDark }) });
  return { vars, root, tags, links };
}
const stored = (mode: 'system' | 'light' | 'dark') => JSON.stringify(makeBootTheme({ theme: mode, accent: 'amber', colorMode: 'mono' }));

test('tema runtime: cambia anche canvas e schema inline del boot, con un unico meta senza media', () => {
  const tags: { content: string; media?: string; removeAttribute: (key: string) => void; remove: () => void }[] = [];
  const makeTag = () => {
    const tag: (typeof tags)[number] = { content: '', media: 'prefers-color-scheme', removeAttribute: () => { delete tag.media; }, remove: () => { tags.splice(tags.indexOf(tag), 1); } };
    return tag;
  };
  tags.push(makeTag(), makeTag());
  const values = new Map<string, string>();
  const style = { colorScheme: 'light', backgroundColor: '', setProperty: (key: string, value: string) => values.set(key, value) };
  const doc = { documentElement: { style }, head: { querySelectorAll: () => [...tags], appendChild: (tag: ReturnType<typeof makeTag>) => { tags.push(tag); return tag; } }, createElement: makeTag };
  for (const dark of [true, false, true]) {
    const background = buildScheme('amber', 'palette', dark).background;
    applyDocumentTheme(doc as unknown as Document, background, dark);
    assert.equal(style.colorScheme, dark ? 'dark' : 'light');
    assert.equal(style.backgroundColor, background);
    assert.equal(values.get('--nummo-boot-bg'), background);
    assert.equal(tags.length, 1);
    assert.equal(tags[0]!.media, undefined);
    assert.equal(tags[0]!.content, background);
  }
  tags.length = 0;
  applyDocumentTheme(doc as unknown as Document, '#0F1511', true);
  assert.equal(tags.length, 1, 'crea il meta anche se assente');
});

test('avvio: lo schema salvato coincide con il tema reale per ogni tinta e modalità', () => {
  for (const accent of accents) for (const colorMode of ['mono', 'palette'] as const) {
    const theme = makeBootTheme({ theme: 'system', accent, colorMode });
    assert.equal(theme.light, buildScheme(accent, colorMode, false).background);
    assert.equal(theme.dark, buildScheme(accent, colorMode, true).background);
    assert.match(theme.light + theme.dark, /^#[0-9A-Fa-f]{6}#[0-9A-Fa-f]{6}$/);
  }
});

test('script di avvio: tema scelto o di sistema, colore della barra unico, colori statici se i dati mancano o sono invalidi', () => {
  const amber = makeBootTheme({ theme: 'dark', accent: 'amber', colorMode: 'mono' });
  const dark = boot({ [bootThemeKey]: stored('dark') });
  assert.equal(dark.vars['--nummo-boot-bg'], amber.dark);
  assert.equal(dark.root.style.colorScheme, 'dark');
  assert.equal(dark.tags[0]!.attrs.content, amber.dark);
  assert.equal('media' in dark.tags[0]!.attrs, false);
  assert.equal(dark.tags[1]!.removed, true);
  assert.equal(boot({ [bootThemeKey]: stored('light') }, { systemDark: true }).vars['--nummo-boot-bg'], amber.light);
  assert.equal(boot({ [bootThemeKey]: stored('system') }, { systemDark: true }).vars['--nummo-boot-bg'], amber.dark);
  assert.equal(boot({ [bootThemeKey]: stored('system') }, { systemDark: false }).vars['--nummo-boot-bg'], amber.light);
  for (const items of [{} as Record<string, string>, { [bootThemeKey]: '{not json' }, { [bootThemeKey]: JSON.stringify({ v: 2, mode: 'dark', dark: '#000000', light: '#ffffff' }) },
    { [bootThemeKey]: JSON.stringify({ v: 1, mode: 'dark', dark: 'red; background: url(//x)', light: '#ffffff' }) }]) {
    const result = boot(items);
    assert.deepEqual(result.vars, {});
    assert.equal(result.tags[0]!.attrs.content, '#F5FBF5');
  }
  assert.doesNotThrow(() => boot({}, { brokenStorage: true }));
});

test('script di avvio: connessioni anticipate solo dopo una sessione cloud', () => {
  assert.deepEqual(boot({ [sessionHintKey]: 'cloud' }).links.map((link) => link.href), [
    'https://identitytoolkit.googleapis.com', 'https://securetoken.googleapis.com', 'https://firestore.googleapis.com']);
  for (const items of [{} as Record<string, string>, { [sessionHintKey]: 'local' }, { [sessionHintKey]: 'https://evil.example' }]) assert.deepEqual(boot(items).links, []);
});

test('indizio di sessione: solo valori noti, storage negato tollerato', () => {
  assert.equal(parseSessionHint('cloud'), 'cloud');
  assert.equal(parseSessionHint('local'), 'local');
  for (const value of [null, '', 'true', 'CLOUD', '{"uid":"x"}']) assert.equal(parseSessionHint(value), null);
  const data = new Map<string, string>();
  const storage = { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value); }, removeItem: (key: string) => { data.delete(key); } };
  writeSessionHint('cloud', storage);
  assert.equal(readSessionHint(storage), 'cloud');
  writeSessionHint(null, storage);
  assert.equal(readSessionHint(storage), null);
  const denied = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); }, removeItem: () => { throw new Error('denied'); } };
  assert.equal(readSessionHint(denied), null);
  assert.doesNotThrow(() => writeSessionHint('cloud', denied));
});

test('metriche iniziali: legge i margini di sicurezza dal CSS e ripiega su zero senza DOM', () => {
  const g = globalThis as Record<string, unknown>;
  const saved = { window: g.window, document: g.document, getComputedStyle: g.getComputedStyle };
  try {
    g.window = { innerWidth: 412, innerHeight: 915 };
    g.document = { createElement: () => ({ style: {}, remove: () => {} }), body: { appendChild: () => {} } };
    g.getComputedStyle = () => ({ paddingTop: '47px', paddingRight: '0px', paddingBottom: '34px', paddingLeft: '' });
    assert.deepEqual(initialSafeAreaMetrics(), { insets: { top: 47, right: 0, bottom: 34, left: 0 }, frame: { x: 0, y: 0, width: 412, height: 915 } });
    g.document = undefined;
    assert.deepEqual(initialSafeAreaMetrics().insets, { top: 0, right: 0, bottom: 0, left: 0 });
  } finally { Object.assign(g, saved); }
});

// public/offline.html (shown by the service worker without a connection): colours of the chosen theme, language, font.
const offlineScript = /<script id="nummo-offline">([\s\S]*?)<\/script>/.exec(readFileSync('public/offline.html', 'utf8'))?.[1] ?? '';
function offline(items: Record<string, string>, { systemDark = false, language = 'en-US', timeZone = 'UTC' } = {}) {
  const vars: Record<string, string> = {}; const classes: string[] = []; const texts: Record<string, string> = {};
  const listeners: Record<string, () => void> = {};
  const tags = [{ attrs: { content: '#F5FBF5', media: 'light' } as Record<string, string>, removed: false }, { attrs: { content: '#0F1511', media: 'dark' } as Record<string, string>, removed: false }]
    .map((tag) => Object.assign(tag, { removeAttribute: (name: string) => { delete tag.attrs[name]; }, setAttribute: (name: string, value: string) => { tag.attrs[name] = value; }, remove: () => { tag.removed = true; } }));
  const root = { lang: 'it', style: { setProperty: (name: string, value: string) => { vars[name] = value; }, colorScheme: '' }, classList: { add: (name: string) => { classes.push(name); } } };
  const element = (id: string) => ({ set textContent(value: string) { texts[id] = value; }, addEventListener: (type: string, listener: () => void) => { listeners[`${id}:${type}`] = listener; } });
  let reloads = 0;
  runInNewContext(offlineScript, {
    document: { documentElement: root, head: { querySelectorAll: () => tags }, getElementById: element },
    navigator: { language }, Intl: { DateTimeFormat: () => ({ resolvedOptions: () => ({ timeZone }) }) },
    localStorage: { getItem: (key: string) => items[key] ?? null }, matchMedia: () => ({ matches: systemDark }),
    location: { reload: () => { reloads++; } }, window: { addEventListener: (type: string, listener: () => void) => { listeners[`window:${type}`] = listener; } },
  });
  return { vars, classes, texts, tags, root, listeners, reloads: () => reloads };
}

test('avvio: lo schema salvato porta anche i colori della pagina offline, uguali al tema reale', () => {
  for (const accent of accents) for (const dark of [false, true]) {
    const scheme = buildScheme(accent, 'palette', dark);
    const ink = makeBootTheme({ theme: 'system', accent, colorMode: 'palette' }).ink![dark ? 'dark' : 'light'];
    assert.deepEqual(ink, { primary: scheme.primary, onPrimary: scheme.onPrimary, onSurface: scheme.onSurface, onSurfaceVariant: scheme.onSurfaceVariant });
    assert.ok(Object.values(ink).every((color) => /^#[0-9A-Fa-f]{6}$/.test(color)));
  }
});

test('pagina offline: tema e lingua scelti, carattere di sistema, riprova e ricarica al ritorno della rete', () => {
  const amber = makeBootTheme({ theme: 'dark', accent: 'amber', colorMode: 'mono' });
  const page = offline({ [bootThemeKey]: JSON.stringify(amber), 'nummo.preferences.v1': JSON.stringify({ language: 'en', font: 'system' }) });
  assert.equal(page.vars['--t-bg'], amber.dark);
  assert.equal(page.vars['--t-primary'], amber.ink!.dark.primary);
  assert.equal(page.vars['--t-on-variant'], amber.ink!.dark.onSurfaceVariant);
  assert.deepEqual(page.classes, ['themed', 'system-font']);
  assert.equal(page.tags[0]!.attrs.content, amber.dark);
  assert.equal(page.tags[1]!.removed, true);
  assert.equal(page.root.lang, 'en');
  assert.deepEqual(page.texts, { title: "You're offline", text: 'Nummo needs a connection to open. It opens again by itself once you are back online.', retry: 'Try again' });
  page.listeners['retry:click']!(); page.listeners['window:online']!();
  assert.equal(page.reloads(), 2);
  // Light theme picked by the system; Italian stays the page's own text.
  const light = offline({ [bootThemeKey]: JSON.stringify(makeBootTheme({ theme: 'system', accent: 'amber', colorMode: 'mono' })) }, { systemDark: false, language: 'it-IT' });
  assert.equal(light.vars['--t-bg'], amber.light);
  assert.deepEqual(light.texts, {});
});

test('pagina offline: valori assenti, vecchi o non validi lasciano colori statici e inglese', () => {
  const old = JSON.stringify({ v: 1, mode: 'dark', dark: '#000000', light: '#ffffff' });
  const bad = JSON.stringify({ ...makeBootTheme({ theme: 'dark', accent: 'mint', colorMode: 'mono' }), ink: { dark: { primary: 'red; x: url(//e)', onPrimary: '#000000', onSurface: '#000000', onSurfaceVariant: '#000000' } } });
  for (const items of [{} as Record<string, string>, { [bootThemeKey]: old }, { [bootThemeKey]: bad }, { [bootThemeKey]: '{x', 'nummo.preferences.v1': '{x' }]) {
    const page = offline(items);
    assert.deepEqual(page.vars, {});
    assert.deepEqual(page.classes, []);
    assert.equal(page.tags[0]!.attrs.content, '#F5FBF5');
    assert.equal(page.root.lang, 'en');
    assert.equal(page.texts.retry, 'Try again');
    // The buttons work even when storage is unreadable.
    assert.ok(page.listeners['retry:click'] && page.listeners['window:online']);
  }
});

test('pagina offline: il fuso italiano seleziona la lingua prima di una scelta esplicita', () => {
  assert.equal(offline({}, { timeZone: 'Europe/Rome' }).root.lang, 'it');
  assert.equal(offline({ 'nummo.preferences.v1': '{"language":"en"}' }, { timeZone: 'Europe/Rome' }).root.lang, 'en');
  assert.equal(offline({ 'nummo.preferences.v1': '{"language":"it"}' }).root.lang, 'it');
});

test('avvio Standard: un vecchio indizio cloud non apre preconnessioni Firebase', () => {
  assert.equal(boot({ 'nummo.storageMode.v1': 'standard', [sessionHintKey]: 'cloud' }).links.length, 0);
  assert.equal(boot({ 'nummo.storageMode.v1': 'advanced', [sessionHintKey]: 'cloud' }).links.length, 3);
});
