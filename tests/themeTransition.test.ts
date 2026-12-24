import assert from 'node:assert/strict';
import test from 'node:test';
import { afterReveal, revealOrigin, revealRadius, themeRevealFade, themeRevealSpring, themeRevealTiming, springTimeAt, springValue, steerDuration, switchTheme, themeAim, themeSwitchAttribute, topEdgeCover } from '../src/theme/themeTransition.ts';
import { applyDocumentTheme, holdDocumentChrome } from '../src/theme/bootTheme.ts';

test('cambio tema: molla morbida, parte da 0, senza rimbalzo visibile, si ferma a 1', () => {
  assert.equal(springValue(themeRevealSpring, 0), 0);
  const samples = Array.from({ length: 200 }, (_, i) => springValue(themeRevealSpring, i / 200));
  const peak = Math.max(...samples);
  assert.ok(peak < 1.001, `nessun rimbalzo visibile, non ${peak}`);
  const at = (value: number) => samples.findIndex((sample) => sample >= value) * 5;
  assert.ok(at(0.9) >= 480 && at(0.9) <= 560, `90 % del raggio verso 520 ms (410 con la molla precedente), non ${at(0.9)}`);
  const { easing, duration } = themeRevealTiming();
  assert.ok(duration >= 900 && duration <= 1000, `durata entro 1 s, non ${duration} ms`);
  assert.match(easing, /^linear\(0, [\d., ]+, 1\)$/);
  const points = easing.slice('linear('.length, -1).split(', ').map(Number);
  assert.equal(points.length, 41);
  assert.ok(Math.abs(springValue(themeRevealSpring, duration / 1000) - 1) < 0.005, 'alla fine della durata la molla è ferma');
});

test('cambio tema: il cerchio copre tutta la finestra dal punto di partenza', () => {
  assert.equal(revealRadius({ x: 0, y: 0 }, 300, 400), 500);
  assert.equal(revealRadius({ x: 300, y: 400 }, 300, 400), 500);
  assert.equal(revealRadius({ x: 150, y: 200 }, 300, 400), 250);
});

test('cambio tema: parte dal centro del controllo, o della finestra se manca o è fuori vista', () => {
  assert.deepEqual(revealOrigin({ left: 340, top: 8, width: 48, height: 48 }, 412, 915), { x: 364, y: 32 });
  assert.deepEqual(revealOrigin(null, 412, 915), { x: 206, y: 457.5 });
  assert.deepEqual(revealOrigin({ left: 0, top: 0, width: 0, height: 0 }, 412, 915), { x: 206, y: 457.5 });
  assert.deepEqual(revealOrigin({ left: 10, top: 2000, width: 40, height: 40 }, 412, 915), { x: 206, y: 457.5 });
});

type Player = { progress: number; cancelled: boolean; onfinish: (() => void) | null; effect: unknown };
// Minimal document: only what switchTheme touches.
function fakeDocument(options: { viewTransitions: boolean; reduced?: boolean; throws?: boolean }) {
  const attributes = new Set<string>();
  const animations: unknown[] = [];
  const players: Player[] = [];
  let ready: () => void = () => undefined;
  let finish: () => void = () => undefined;
  const root = {
    setAttribute: (name: string) => attributes.add(name), removeAttribute: (name: string) => attributes.delete(name),
    animate: (...args: unknown[]) => {
      animations.push(args);
      const player = { progress: 0, cancelled: false, onfinish: null as (() => void) | null, pause: () => {}, cancel: () => { player.cancelled = true; },
        effect: { getComputedTiming: () => ({ progress: player.progress }) } };
      players.push(player);
      return player;
    },
  };
  const doc = {
    addEventListener: () => {}, removeEventListener: () => {},
    documentElement: root, body: {}, activeElement: { getBoundingClientRect: () => ({ left: 340, top: 8, width: 48, height: 48 }) },
    defaultView: {
      innerWidth: 412, innerHeight: 915, matchMedia: () => ({ matches: options.reduced ?? false }),
      CSS: { supports: () => true },
    },
    ...(options.viewTransitions ? {
      startViewTransition(update: () => void) {
        if (options.throws) throw new Error('InvalidStateError');
        update();
        return { ready: new Promise<void>((resolve) => { ready = resolve; }), finished: new Promise<void>((resolve) => { finish = resolve; }) };
      },
    } : {}),
  };
  return { doc: doc as unknown as Document, attributes, animations, players, ready: () => ready(), finish: () => finish() };
}

test('cambio tema: senza View Transitions, con movimento ridotto o in errore il tema cambia subito', () => {
  for (const options of [{ viewTransitions: false }, { viewTransitions: true, reduced: true }, { viewTransitions: true, throws: true }]) {
    const fake = fakeDocument(options);
    let applied = 0;
    switchTheme(fake.doc, () => { applied++; }, { reducedMotion: false, dark: true });
    assert.equal(applied, 1);
    assert.equal(fake.animations.length, 0);
    assert.equal(fake.attributes.has(themeSwitchAttribute), false);
  }
  const fake = fakeDocument({ viewTransitions: true });
  let applied = 0;
  switchTheme(fake.doc, () => { applied++; }, { reducedMotion: true, dark: true });
  assert.equal(applied, 1);
  assert.equal(fake.animations.length, 0);
});

test('cambio tema: transizioni CSS spente durante l’istantanea, poi cerchio dal pulsante su tutta la finestra', async () => {
  const fake = fakeDocument({ viewTransitions: true });
  let applied = 0;
  switchTheme(fake.doc, () => { applied++; }, { reducedMotion: false, dark: true });
  assert.equal(applied, 1);
  assert.equal(fake.attributes.has(themeSwitchAttribute), true);
  fake.ready();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(fake.attributes.has(themeSwitchAttribute), false);
  assert.equal(fake.animations.length, 3, 'cerchio, dissolvenza e la pausa che tiene aperta la transizione');
  const [keyframes, timing] = fake.animations[1] as [{ clipPath: string[] }, { pseudoElement: string; duration: number }];
  const radius = revealRadius({ x: 364, y: 32 }, 412, 915);
  assert.deepEqual(keyframes.clipPath, ['circle(0px at 364px 32px)', `circle(${radius}px at 364px 32px)`]);
  assert.equal(timing.pseudoElement, '::view-transition-new(root)');
  assert.equal(timing.duration, themeRevealTiming().duration);
  const [fade, fadeTiming] = fake.animations[2] as [{ opacity: number[] }, { pseudoElement: string; duration: number }];
  assert.deepEqual(fade.opacity, [0, 1]);
  assert.equal(fadeTiming.pseudoElement, '::view-transition-new(root)');
  assert.equal(fadeTiming.duration, themeRevealFade);
});

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

const radiusOf = (call: unknown) => ((call as [{ clipPath: string[] }])[0].clipPath ?? []).map((value) => Math.round(parseFloat(value.slice('circle('.length))));

test('cambio tema: premuto di nuovo il cerchio torna indietro da dov’è, il vecchio tema si applica a cerchio chiuso', async () => {
  const fake = fakeDocument({ viewTransitions: true });
  const applied: string[] = [];
  const ask = (dark: boolean) => switchTheme(fake.doc, () => { applied.push(dark ? 'dark' : 'light'); }, { reducedMotion: false, dark });
  const full = Math.round(revealRadius({ x: 364, y: 32 }, 412, 915));
  assert.equal(themeAim(fake.doc), null);
  ask(true);
  fake.ready();
  await tick();
  const [hold, opening] = fake.players;
  opening!.progress = 0.5;
  ask(false);
  assert.equal(themeAim(fake.doc), false);
  assert.deepEqual(applied, ['dark'], 'non ancora: il cerchio si sta chiudendo');
  assert.equal(opening!.cancelled, true);
  const [start, end] = radiusOf(fake.animations.at(-1));
  assert.ok(Math.abs(start! - full / 2) <= 1 && end === 0, `da metà raggio a zero, non ${start} → ${end}`);
  fake.players.at(-1)!.progress = 0.5;
  ask(true);
  const [again, wide] = radiusOf(fake.animations.at(-1));
  assert.ok(Math.abs(again! - full / 4) <= 1 && wide === full, 'terza pressione: di nuovo avanti da dov’è');
  ask(false);
  applied.length = 0;
  fake.players.at(-1)!.onfinish!();
  assert.deepEqual(applied, ['light']);
  assert.equal(hold!.cancelled, true);
  fake.finish();
  await tick();
  assert.equal(themeAim(fake.doc), null);
  assert.equal(fake.attributes.size, 0);
  assert.deepEqual(applied, ['light'], 'una volta sola');
  assert.ok(steerDuration(1, 0) > steerDuration(0.3, 0) && steerDuration(1, 0) < 500);
});

test('cambio tema: una scelta diversa da quella della vecchia pagina finisce in fretta il cerchio e ne apre un altro', async () => {
  const fake = fakeDocument({ viewTransitions: true });
  const applied: string[] = [];
  let saved = 'system';
  const ask = (choice: string, dark: boolean) => switchTheme(fake.doc, () => { saved = choice; applied.push(choice); }, { reducedMotion: false, dark, choice, shown: () => saved });
  const full = Math.round(revealRadius({ x: 364, y: 32 }, 412, 915));
  ask('light', false);
  fake.ready();
  await tick();
  fake.players[1]!.progress = 0.5;
  ask('dark', true);
  const [start, end] = radiusOf(fake.animations.at(-1));
  assert.ok(Math.abs(start! - full / 2) <= 1 && end === full, 'avanti: la vecchia pagina mostra ancora "Sistema"');
  assert.ok((fake.animations.at(-1) as [unknown, { duration: number }])[1].duration < 220);
  fake.players.at(-1)!.progress = 0.5;
  ask('system', true);
  assert.equal(radiusOf(fake.animations.at(-1))[1], 0, '"Sistema" è sulla vecchia pagina: indietro');
  fake.players.at(-1)!.progress = 0.5;
  ask('dark', true);
  assert.equal(radiusOf(fake.animations.at(-1))[1], full);
  assert.deepEqual(applied, ['light']);
  fake.players.at(-1)!.onfinish!();
  fake.finish();
  await tick();
  assert.deepEqual(applied, ['light', 'dark']);
  assert.equal(themeAim(fake.doc), true, 'il cerchio di "Scuro" è in corso');
});

test('cambio tema: con i riquadri di "Tema" vivi sopra il cerchio, ogni scelta opposta lo fa tornare indietro; coperti, no', async () => {
  for (const covered of [false, true]) {
    const fake = fakeDocument({ viewTransitions: true });
    const names: string[] = [];
    const choice = { getBoundingClientRect: () => ({ left: 20, right: 390, top: 400, bottom: 464, width: 370, height: 64 }), contains: (hit: unknown) => hit === choice, querySelector: () => null,
      style: { setProperty: (_: string, value: string) => names.push(value), removeProperty: () => names.push('') } };
    Object.assign(fake.doc, { querySelectorAll: (selector: string) => selector === '[data-theme-choice]' ? [choice] : [], elementFromPoint: () => covered ? {} : choice });
    let saved = 'system';
    const ask = (value: string, dark: boolean) => switchTheme(fake.doc, () => { saved = value; }, { reducedMotion: false, dark, choice: value, shown: () => saved });
    ask('light', false);
    fake.ready();
    await tick();
    fake.players[1]!.progress = 0.5;
    ask('dark', true);
    assert.equal(radiusOf(fake.animations.at(-1))[1] === 0, !covered);
    fake.players.at(-1)!.onfinish!();
    fake.finish();
    await tick();
    assert.equal(saved, 'dark');
    assert.deepEqual(names, covered ? [] : ['theme-choice', '']);
  }
});

test('cambio tema: "Sistema" con lo stesso aspetto si applica subito, senza girare il cerchio', async () => {
  const fake = fakeDocument({ viewTransitions: true });
  const applied: string[] = [];
  switchTheme(fake.doc, () => { applied.push('dark'); }, { reducedMotion: false, dark: true });
  fake.ready();
  await tick();
  const before = fake.animations.length;
  switchTheme(fake.doc, () => { applied.push('system'); }, { reducedMotion: false, dark: true });
  assert.deepEqual(applied, ['dark', 'system']);
  assert.equal(fake.animations.length, before);
});

test('cambio tema: premuto prima che il cerchio esista resta chiuso, senza lampo del nuovo tema', async () => {
  const early = fakeDocument({ viewTransitions: true });
  const applied: string[] = [];
  switchTheme(early.doc, () => { applied.push('dark'); }, { reducedMotion: false, dark: true });
  switchTheme(early.doc, () => { applied.push('light'); }, { reducedMotion: false, dark: false });
  assert.deepEqual(applied, ['dark']);
  early.ready();
  await tick();
  assert.deepEqual(radiusOf(early.animations.at(-1)), [0, 0]);
  // Dropped by the browser before the circle closes: the last choice is not lost.
  early.finish();
  await tick();
  assert.deepEqual(applied, ['dark', 'light']);
  assert.equal(themeAim(early.doc), null);
});

test('cambio tema: premuto mentre la transizione finisce apre un cerchio nuovo', async () => {
  const fake = fakeDocument({ viewTransitions: true });
  const applied: string[] = [];
  const ask = (dark: boolean) => switchTheme(fake.doc, () => { applied.push(dark ? 'dark' : 'light'); }, { reducedMotion: false, dark });
  ask(true);
  fake.ready();
  await tick();
  fake.players[1]!.onfinish!();
  ask(false);
  assert.deepEqual(applied, ['dark'], 'aspetta la fine');
  fake.finish();
  await tick();
  assert.deepEqual(applied, ['dark', 'light']);
  assert.equal(themeAim(fake.doc), false, 'un nuovo cerchio è in corso');
});

test('cambio tema: il lavoro che bloccherebbe il cerchio aspetta la fine, senza cerchio parte subito', async () => {
  const fake = fakeDocument({ viewTransitions: true });
  const done: string[] = [];
  afterReveal(fake.doc, () => done.push('subito'));
  assert.deepEqual(done, ['subito']);
  switchTheme(fake.doc, () => { afterReveal(fake.doc, () => done.push('dopo')); }, { reducedMotion: false, dark: true });
  afterReveal(fake.doc, () => done.push('annullato'))();
  fake.ready();
  await tick();
  assert.deepEqual(done, ['subito'], 'cerchio in corso');
  fake.finish();
  await tick();
  assert.deepEqual(done, ['subito', 'dopo']);
  const failing = fakeDocument({ viewTransitions: true, throws: true });
  switchTheme(failing.doc, () => { afterReveal(failing.doc, () => done.push('errore')); }, { reducedMotion: false, dark: true });
  assert.equal(done.at(-1), 'errore');
});

// Document for applyDocumentTheme: records the theme-color written to the meta tag.
function chromeDocument() {
  const style = { colorScheme: '', backgroundColor: '', setProperty: () => {} };
  const meta = { content: '', removeAttribute: () => {}, remove: () => {} };
  return { doc: { documentElement: { style }, head: { querySelectorAll: () => [meta] }, defaultView: {} } as unknown as Document, meta, style };
}

test('cambio tema: le barre del sistema aspettano il cerchio, la pagina no; una presa più recente scarta la vecchia', () => {
  const { doc, meta, style } = chromeDocument();
  holdDocumentChrome()(); // a reveal of a previous test may still hold the bars: a newer hold supersedes it
  applyDocumentTheme(doc, '#FFFFFF', false);
  assert.equal(meta.content, '#FFFFFF', 'senza presa: subito');
  const release = holdDocumentChrome();
  applyDocumentTheme(doc, '#101411', true);
  applyDocumentTheme(doc, '#121512', true);
  assert.equal(style.backgroundColor, '#121512', 'lo sfondo della pagina cambia subito (istantanea nuova)');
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

test('cambio tema: durante la presa le barre passano da una pagina all’altra, avanti e indietro', () => {
  const { doc, meta } = chromeDocument();
  holdDocumentChrome()();
  applyDocumentTheme(doc, '#101411', true);
  const hold = holdDocumentChrome();
  applyDocumentTheme(doc, '#FFFFFF', false);
  hold.show(doc, true);
  assert.equal(meta.content, '#FFFFFF');
  hold.show(doc, false);
  assert.equal(meta.content, '#101411', 'il cerchio è tornato sotto il bordo in alto');
  applyDocumentTheme(doc, '#101411', true);
  hold();
  assert.equal(meta.content, '#101411');
  hold.show(doc, false);
  assert.equal(meta.content, '#101411', 'presa finita: nessun effetto');
});

test('cambio tema: le icone della barra di stato cambiano quando il cerchio le raggiunge, non a molla ferma', () => {
  const width = 412;
  const fromButton = { x: 364, y: 32 };
  const fromCentre = { x: 206, y: 457.5 };
  const buttonRadius = revealRadius(fromButton, width, 915);
  const centreRadius = revealRadius(fromCentre, width, 915);
  assert.ok(Math.abs(topEdgeCover(fromButton, width, buttonRadius) - Math.hypot(364 - 0.15 * 412, 8) / buttonRadius) < 1e-9);
  assert.equal(topEdgeCover({ x: 0, y: 0 }, 100, 0), 0);
  const { duration } = themeRevealTiming();
  const early = springTimeAt(themeRevealSpring, topEdgeCover(fromButton, width, buttonRadius), duration);
  const middle = springTimeAt(themeRevealSpring, topEdgeCover(fromCentre, width, centreRadius), duration);
  assert.ok(early > 0 && early < 200, `dal pulsante in alto: presto, non ${early} ms`);
  assert.ok(middle > 400 && middle < 700, `dal centro, con gli angoli ancora scoperti: non a fine animazione (${duration} ms) ma a ${middle} ms`);
  assert.ok(springValue(themeRevealSpring, early / 1000) >= topEdgeCover(fromButton, width, buttonRadius));
  assert.equal(springTimeAt(themeRevealSpring, 0, duration), 0);
  assert.equal(springTimeAt(themeRevealSpring, 1.5, duration), duration);
});
