import assert from 'node:assert/strict';
import test from 'node:test';
import { applyDocumentTheme, holdDocumentChrome } from '../src/theme/bootTheme.ts';
import { afterReveal, springEasing, springValue, switchTheme, themeAim, themeRevealAttribute, themeSwitchAttribute } from '../src/theme/themeTransition.ts';

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

test('molla: parte da 0, si ferma a 1 e diventa un easing CSS della stessa durata', () => {
  const spring = { stiffness: 380, damping: 0.8 * 2 * Math.sqrt(380), mass: 1 };
  assert.equal(springValue(spring, 0), 0);
  assert.ok(Math.abs(springValue(spring, 2) - 1) < 0.001);
  const { easing, duration } = springEasing(spring);
  assert.match(easing, /^linear\(0, .*, 1\)$/);
  assert.ok(duration > 200 && duration < 800, `${duration} ms`);
});

// Minimal document: only what switchTheme touches. Each view transition is finished by hand.
function fakeDocument(options: { viewTransitions: boolean; reduced?: boolean; throws?: boolean }) {
  const attributes = new Set<string>();
  const rates = [1, 1];
  const started: { ready: () => void; finish: () => void }[] = [];
  const doc = {
    addEventListener: () => {}, removeEventListener: () => {}, querySelector: () => null, querySelectorAll: () => [],
    getAnimations: () => rates.map((_, index) => ({ effect: { pseudoElement: index === 0 ? '::view-transition-old(root)' : null }, updatePlaybackRate: (rate: number) => { rates[index] = rate; } })),
    documentElement: { setAttribute: (name: string) => attributes.add(name), removeAttribute: (name: string) => attributes.delete(name) },
    defaultView: { matchMedia: () => ({ matches: options.reduced ?? false }) },
    ...(options.viewTransitions ? {
      startViewTransition(update: () => void) {
        if (options.throws) throw new Error('InvalidStateError');
        update();
        const entry = { ready: () => {}, finish: () => {} };
        started.push(entry);
        return { ready: new Promise<void>((resolve) => { entry.ready = resolve; }), finished: new Promise<void>((resolve) => { entry.finish = resolve; }) };
      },
    } : {}),
  };
  return { doc: doc as unknown as Document, attributes, started, rates };
}

test('cambio tema: senza View Transitions, con movimento ridotto o in errore il tema cambia subito', () => {
  for (const options of [{ viewTransitions: false }, { viewTransitions: true, reduced: true }, { viewTransitions: true, throws: true }]) {
    const fake = fakeDocument(options);
    let applied = 0;
    switchTheme(fake.doc, () => { applied += 1; }, { reducedMotion: false, dark: true });
    assert.equal(applied, 1);
    assert.equal(fake.attributes.size, 0);
    assert.equal(themeAim(fake.doc), null);
  }
  const fake = fakeDocument({ viewTransitions: true });
  let applied = false;
  switchTheme(fake.doc, () => { applied = true; }, { reducedMotion: true, dark: true });
  assert.ok(applied);
  assert.equal(fake.started.length, 0);
});

test('cambio tema: transizioni CSS spente mentre si disegna la pagina nuova, sfondi fermi fino a fine dissolvenza', async () => {
  const fake = fakeDocument({ viewTransitions: true });
  switchTheme(fake.doc, () => assert.ok(fake.attributes.has(themeSwitchAttribute)), { reducedMotion: false, dark: true });
  assert.equal(themeAim(fake.doc), true);
  fake.started[0]!.ready();
  await tick();
  assert.deepEqual([...fake.attributes], [themeRevealAttribute]);
  fake.started[0]!.finish();
  await tick();
  assert.equal(fake.attributes.size, 0);
  assert.equal(themeAim(fake.doc), null);
});

test('cambio tema: durante la dissolvenza conta solo l’ultima scelta, applicata alla fine', async () => {
  const fake = fakeDocument({ viewTransitions: true });
  const applied: string[] = [];
  const ask = (theme: string, dark: boolean) => switchTheme(fake.doc, () => applied.push(theme), { reducedMotion: false, dark });
  ask('light', false);
  ask('dark', true);
  ask('light', false);
  ask('system', true);
  assert.deepEqual(applied, ['light']);
  assert.deepEqual(fake.rates, [3, 1], 'il resto della dissolvenza accelera, le altre animazioni no');
  assert.equal(themeAim(fake.doc), true);
  fake.started[0]!.finish();
  await tick();
  assert.deepEqual(applied, ['light', 'system']);
  assert.equal(fake.started.length, 2, 'aspetto diverso: una dissolvenza sua');
  ask('dark', true);
  fake.started[1]!.finish();
  await tick();
  assert.deepEqual(applied, ['light', 'system', 'dark']);
  assert.equal(fake.started.length, 2, 'stesso aspetto: nessuna dissolvenza');
  assert.equal(themeAim(fake.doc), null);
});

test('cambio tema: il lavoro che bloccherebbe la dissolvenza aspetta la fine di tutte, senza dissolvenza parte subito', async () => {
  const fake = fakeDocument({ viewTransitions: true });
  const done: string[] = [];
  const ask = (dark: boolean) => switchTheme(fake.doc, () => {}, { reducedMotion: false, dark });
  afterReveal(fake.doc, () => done.push('subito'));
  assert.deepEqual(done, ['subito']);
  ask(true);
  afterReveal(fake.doc, () => done.push('dopo'));
  afterReveal(fake.doc, () => done.push('annullato'))();
  ask(false);
  fake.started[0]!.finish();
  await tick();
  assert.deepEqual(done, ['subito'], 'è partita la seconda');
  fake.started[1]!.finish();
  await tick();
  assert.deepEqual(done, ['subito', 'dopo']);
});

// Document for applyDocumentTheme: records the theme-color written to the meta tag.
function chromeDocument() {
  const style = { colorScheme: '', backgroundColor: '', setProperty: () => {} };
  const meta = { content: '', removeAttribute: () => {}, remove: () => {} };
  return { doc: { documentElement: { style }, head: { querySelectorAll: () => [meta] }, defaultView: {} } as unknown as Document, meta, style };
}

test('cambio tema: le barre del sistema aspettano la pagina nuova, la pagina no; una presa più recente scarta la vecchia', () => {
  const { doc, meta, style } = chromeDocument();
  holdDocumentChrome()(); // a fade of a previous test may still hold the bars: a newer hold supersedes it
  applyDocumentTheme(doc, '#FFFFFF', false);
  assert.equal(meta.content, '#FFFFFF', 'senza presa: subito');
  const release = holdDocumentChrome();
  applyDocumentTheme(doc, '#101411', true);
  applyDocumentTheme(doc, '#121512', true);
  assert.equal(style.backgroundColor, '#121512', 'lo sfondo della pagina cambia subito (sotto l’immagine)');
  assert.equal(meta.content, '#FFFFFF', 'theme-color in attesa');
  release();
  assert.equal(meta.content, '#121512', 'al rilascio l’ultimo colore chiesto');
  release();
  const first = holdDocumentChrome();
  applyDocumentTheme(doc, '#000001', true);
  const second = holdDocumentChrome();
  first();
  assert.equal(meta.content, '#121512', 'presa superata: nessun colore vecchio');
  applyDocumentTheme(doc, '#FAFAFA', false);
  second();
  assert.equal(meta.content, '#FAFAFA');
});
