import assert from 'node:assert/strict';
import { test } from 'node:test';
import { androidKeyboardInset, androidTextEntryInset, batchKeyboardReports, initialFocusAllowed, isTextEntry, keyboardOpen, markViewportMoving, missingScrollRoom, nextFormFloor, nextKeyboardReference, observeViewportShrink, observeVirtualKeyboard, observeViewportHeight, observeViewportTop, reserveScrollPadding, revealDelta, stickyBottomProperty, viewportMovingAttribute, visibleViewportHeight, visibleViewportTop } from '../src/theme/viewport.ts';

test('IME Android: il blur conserva la geometria fino alla fine della chiusura', () => {
  const input = { tagName: 'INPUT' };
  assert.equal(androidTextEntryInset(914, 881, 1, input), 33);
  assert.equal(androidTextEntryInset(914, 610, 1, null, true), 304, 'l’editor è stato smontato con la tastiera ancora aperta');
  assert.equal(androidTextEntryInset(914, 902, 1, null, true), 12);
  assert.equal(androidTextEntryInset(914, 913, 1, null, true), 0, 'tolleranza all’arrotondamento a fine animazione');
  assert.equal(androidTextEntryInset(914, 881, 1, null), 0, 'una finestra più corta senza focus non apre l’IME');
});

test('viewport: tastiera e barre browser riducono lo spazio disponibile; fallback senza API e zoom indipendente', () => {
  assert.equal(visibleViewportHeight(900, { height: 750.4, scale: 1 }), 751);
  assert.equal(visibleViewportHeight(914, { height: 2400 / 2.625, scale: 1 }), 915, 'nessuna riga di pixel scoperta in fondo');
  assert.equal(visibleViewportHeight(900, { height: 900.00006, scale: 1 }), 900, 'rumore di virgola mobile');
  assert.equal(visibleViewportHeight(900, { height: 380, scale: 1 }), 380);
  assert.equal(visibleViewportHeight(900, null), 900);
  assert.equal(visibleViewportHeight(900, { height: 380, scale: 2 }), null);
  assert.equal(visibleViewportHeight(0, null), null);
  assert.equal(visibleViewportHeight(NaN, null), null);
});

test('viewport: apertura/chiusura tastiera, rotazione, zoom e rimozione dei listener', () => {
  const visual = Object.assign(new EventTarget(), { height: 750, scale: 1 });
  const target = Object.assign(new EventTarget(), { innerHeight: 900, visualViewport: visual });
  const heights: number[] = [];
  const stop = observeViewportHeight(target as unknown as Window, (height) => heights.push(height));
  visual.height = 380;
  visual.dispatchEvent(new Event('resize'));
  target.dispatchEvent(new Event('resize')); // Same height is not emitted twice.
  visual.height = 750;
  visual.dispatchEvent(new Event('resize'));
  visual.scale = 2; visual.height = 375;
  visual.dispatchEvent(new Event('resize')); // Pinch zoom must not reflow the app.
  visual.scale = 1; visual.height = 400;
  target.dispatchEvent(new Event('resize')); // Landscape.
  assert.deepEqual(heights, [750, 380, 750, 400]);
  stop();
  visual.height = 800;
  visual.dispatchEvent(new Event('resize'));
  target.dispatchEvent(new Event('resize'));
  assert.deepEqual(heights, [750, 380, 750, 400]);
});

test('viewport: ridimensionamento finestra senza VisualViewport', () => {
  const target = Object.assign(new EventTarget(), { innerHeight: 900 });
  const heights: number[] = [];
  const stop = observeViewportHeight(target as unknown as Window, (height) => heights.push(height));
  target.innerHeight = 600;
  target.dispatchEvent(new Event('resize'));
  assert.deepEqual(heights, [900, 600]);
  stop();
});

test('viewport: Home e multitasking ignorano misure nascoste e rimisurano alla ripresa senza resize', () => {
  const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  const visual = Object.assign(new EventTarget(), { height: 915, scale: 1 });
  const target = Object.assign(new EventTarget(), { innerHeight: 915, visualViewport: visual, document: doc });
  const heights: number[] = [];
  const stop = observeViewportHeight(target as unknown as Window, (height) => heights.push(height));
  doc.visibilityState = 'hidden';
  visual.height = 400;
  visual.dispatchEvent(new Event('resize'));
  doc.dispatchEvent(new Event('visibilitychange'));
  assert.deepEqual(heights, [915]);
  visual.height = 880;
  doc.visibilityState = 'visible';
  doc.dispatchEvent(new Event('visibilitychange'));
  visual.height = 915;
  target.dispatchEvent(new Event('pageshow'));
  assert.deepEqual(heights, [915, 880, 915]);
  stop();
  visual.height = 600;
  doc.dispatchEvent(new Event('visibilitychange'));
  target.dispatchEvent(new Event('pageshow'));
  assert.deepEqual(heights, [915, 880, 915]);
});

test('tastiera virtuale: riferimento per larghezza, soglia, solo con un campo di testo attivo', () => {
  let reference = nextKeyboardReference(null, 412, 915);
  reference = nextKeyboardReference(reference, 412, 503); // keyboard: the tallest height is kept
  assert.deepEqual(reference, { width: 412, tallest: 915 });
  assert.equal(keyboardOpen(reference, 503, true), true);
  assert.equal(keyboardOpen(reference, 503, false), false, 'senza campo attivo non è una tastiera');
  assert.equal(keyboardOpen(reference, 860, true), false, 'barre del browser: sotto la soglia');
  assert.equal(keyboardOpen(null, 503, true), false);
  assert.deepEqual(nextKeyboardReference(reference, 915, 412), { width: 915, tallest: 412 }, 'rotazione: nuovo riferimento');
});

test('tastiera virtuale: campi che la aprono', () => {
  assert.equal(isTextEntry({ tagName: 'INPUT', type: 'text' }), true);
  assert.equal(isTextEntry({ tagName: 'INPUT' }), true);
  assert.equal(isTextEntry({ tagName: 'TEXTAREA' }), true);
  assert.equal(isTextEntry({ tagName: 'DIV', isContentEditable: true }), true);
  assert.equal(isTextEntry({ tagName: 'INPUT', type: 'text', readOnly: true }), false, 'Data/Categoria sono in sola lettura');
  assert.equal(isTextEntry({ tagName: 'INPUT', type: 'checkbox' }), false);
  assert.equal(isTextEntry({ tagName: 'TEXTAREA', disabled: true }), false);
  assert.equal(isTextEntry({ tagName: 'BUTTON' }), false);
  assert.equal(isTextEntry({ tagName: 'BODY' }), false);
  assert.equal(isTextEntry(null), false);
});

test('overlay: su touch nessun campo di testo riceve il focus all\'apertura, sul desktop sì', () => {
  assert.equal(initialFocusAllowed({ tagName: 'INPUT', type: 'text' }, true), false, 'Importo in Modifica spesa su smartphone');
  assert.equal(initialFocusAllowed({ tagName: 'TEXTAREA' }, true), false);
  assert.equal(initialFocusAllowed({ tagName: 'INPUT', type: 'text' }, false), true, 'tastiera fisica e mouse');
  assert.equal(initialFocusAllowed({ tagName: 'BUTTON' }, true), true, 'voci di menu e pulsanti restano il primo focus');
  assert.equal(initialFocusAllowed({ tagName: 'INPUT', type: 'text', readOnly: true }, true), true);
  assert.equal(initialFocusAllowed({ tagName: 'INPUT', type: 'text' }, true, true), false, 'Nuova lista e Nuovo fondo: niente tastiera da sola su smartphone (23 novembre)');
  assert.equal(initialFocusAllowed({ tagName: 'INPUT', type: 'text' }, true, 'touch'), true, 'Nuova lista: la tastiera si apre da sola (27 novembre)');
  assert.equal(initialFocusAllowed({ tagName: 'INPUT', type: 'text' }, false, true), true);
});

test('tastiera virtuale: apertura, passaggio tra campi, chiusura, zoom e rimozione dei listener', async () => {
  const tick = () => new Promise((resolve) => setTimeout(resolve, 5));
  const doc = Object.assign(new EventTarget(), { activeElement: { tagName: 'BODY' } as object });
  const visual = Object.assign(new EventTarget(), { height: 915, width: 412, scale: 1 });
  const touch = { matches: true };
  const target = Object.assign(new EventTarget(), { innerHeight: 915, innerWidth: 412, visualViewport: visual, document: doc, matchMedia: () => touch });
  const states: boolean[] = [];
  const confirmed: boolean[] = [];
  const stop = observeVirtualKeyboard(target as unknown as Window, (open) => states.push(open), (value) => confirmed.push(value));
  const input = { tagName: 'INPUT', type: 'text' }, area = { tagName: 'TEXTAREA' };
  doc.activeElement = input; doc.dispatchEvent(new Event('focusin')); await tick();
  assert.deepEqual(states, [], 'focus senza riduzione: tastiera fisica');
  visual.height = 503; visual.dispatchEvent(new Event('resize'));
  assert.deepEqual(states, [true]);
  // Importo → Descrizione passes through <body>: no flicker.
  doc.activeElement = { tagName: 'BODY' }; doc.dispatchEvent(new Event('focusout'));
  doc.activeElement = area; doc.dispatchEvent(new Event('focusin')); await tick();
  assert.deepEqual(states, [true]);
  visual.scale = 2; visual.height = 300; visual.dispatchEvent(new Event('resize'));
  assert.deepEqual(states, [true], 'pinch zoom ignorato');
  visual.scale = 1; visual.height = 915; visual.dispatchEvent(new Event('resize'));
  assert.deepEqual(states, [true, false], 'tastiera chiusa con il campo ancora attivo (tasto indietro)');
  visual.height = 503; visual.dispatchEvent(new Event('resize'));
  doc.activeElement = { tagName: 'BODY' }; doc.dispatchEvent(new Event('focusout')); await tick();
  assert.deepEqual(states, [true, false, true], 'blur: la tastiera sta ancora chiudendosi');
  visual.height = 900; visual.dispatchEvent(new Event('resize'));
  assert.deepEqual(states, [true, false, true], 'la barra resta nascosta durante la chiusura');
  visual.height = 915; visual.dispatchEvent(new Event('resize'));
  assert.deepEqual(states, [true, false, true, false], 'la navigazione torna a viewport ripristinato');
  touch.matches = false;
  doc.activeElement = input; doc.dispatchEvent(new Event('focusin')); await tick();
  visual.height = 503; visual.dispatchEvent(new Event('resize'));
  assert.deepEqual(states, [true, false, true, false], 'un ridimensionamento del desktop lascia visibili le azioni');
  stop();
  doc.activeElement = input; doc.dispatchEvent(new Event('focusin')); visual.dispatchEvent(new Event('resize')); await tick();
  assert.deepEqual(states, [true, false, true, false]);
  assert.deepEqual(confirmed, [true, false, true, false], 'lo spazio della barra si libera solo con tastiera confermata e torna alla fine della chiusura');
});

test('tastiera virtuale: il tocco che entra in un campo anticipa l’apertura, nessun flash nei primi resize e fallback con tastiera fisica', (context) => {
  context.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const body = { tagName: 'BODY' }, input = { tagName: 'INPUT', type: 'text' }, picker = { ...input, readOnly: true };
  const doc = Object.assign(new EventTarget(), { activeElement: body as object });
  const visual = Object.assign(new EventTarget(), { height: 915, width: 412, scale: 1 });
  const target = Object.assign(new EventTarget(), { innerHeight: 915, innerWidth: 412, visualViewport: visual, document: doc });
  const states: boolean[] = [];
  const confirmed: boolean[] = [];
  const stop = observeVirtualKeyboard(target as unknown as Window, (open) => states.push(open), (value) => confirmed.push(value));
  const pointer = (type: string, pointerType: string, entry: object) => {
    const event = Object.assign(new Event(type), { pointerType });
    Object.defineProperty(event, 'target', { value: entry });
    doc.dispatchEvent(event);
  };
  const focus = (entry: object) => { doc.activeElement = entry; doc.dispatchEvent(new Event('focusin')); };
  // A tap: pointerdown, pointerup, then the focus.
  const tap = (entry: object, pointerType = 'touch') => { pointer('pointerdown', pointerType, entry); pointer('pointerup', pointerType, entry); focus(entry); };
  tap(input, 'mouse');
  focus(body); context.mock.timers.tick(10);
  tap(picker);
  focus(body); context.mock.timers.tick(10);
  assert.deepEqual(states, [], 'mouse e picker non anticipano la tastiera');
  pointer('pointerdown', 'touch', input);
  assert.deepEqual(states, [], 'la sola pressione non nasconde la barra: potrebbe diventare uno scorrimento');
  pointer('pointerup', 'touch', input); focus(input);
  assert.deepEqual(states, [true], 'barra nascosta al focus dato dal tocco, prima del primo resize');
  assert.deepEqual(confirmed, [], 'il tocco non deve liberare spazio e spostare il bersaglio');
  visual.height = 880; visual.dispatchEvent(new Event('resize'));
  assert.deepEqual(states, [true], 'nessuna ricomparsa all’inizio dell’animazione');
  visual.height = 503; visual.dispatchEvent(new Event('resize'));
  context.mock.timers.tick(1000);
  assert.deepEqual(states, [true], 'tastiera confermata dal viewport');
  assert.deepEqual(confirmed, [true]);
  // Back closes the keyboard, the field keeps the focus; a tap on it opens the keyboard again without a new focus.
  visual.height = 915; visual.dispatchEvent(new Event('resize'));
  assert.deepEqual(states, [true, false]);
  pointer('pointerdown', 'touch', input); pointer('pointerup', 'touch', input);
  assert.deepEqual(states, [true, false, true], 'tocco sul campo già attivo: anticipo al rilascio');
  visual.height = 860; visual.dispatchEvent(new Event('resize'));
  context.mock.timers.tick(1000);
  assert.deepEqual(states, [true, false, true, false], 'con sole barre browser il tocco non lascia la barra nascosta');
  assert.deepEqual(confirmed, [true, false], 'il fallback non cambia la geometria della pagina');
  // A focus long after the touch (programmatic) does not count as a touch.
  focus(body); context.mock.timers.tick(10);
  pointer('pointerup', 'touch', input); context.mock.timers.tick(600); focus(input);
  assert.deepEqual(states, [true, false, true, false], 'focus lontano dal tocco: nessun anticipo');
  focus(body); context.mock.timers.tick(10);
  const openEditor = { tagName: 'BUTTON' };
  tap(openEditor);
  focus(input);
  assert.deepEqual(states, [true, false, true, false, true], 'il tocco apre un editor che mette a fuoco il primo campo');
  stop();
  context.mock.timers.tick(1000);
  assert.deepEqual(states, [true, false, true, false, true], 'cleanup annulla anche l’anticipo pendente');
});

test('tastiera virtuale: uno scorrimento iniziato su un campo non fa sparire la barra', (context) => {
  context.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const body = { tagName: 'BODY' }, input = { tagName: 'INPUT', type: 'text' };
  const doc = Object.assign(new EventTarget(), { activeElement: body as object });
  const visual = Object.assign(new EventTarget(), { height: 844, width: 390, scale: 1 });
  const target = Object.assign(new EventTarget(), { innerHeight: 844, innerWidth: 390, visualViewport: visual, document: doc });
  const states: boolean[] = [];
  const stop = observeVirtualKeyboard(target as unknown as Window, (open) => states.push(open));
  const touch = (type: string) => {
    const event = Object.assign(new Event(type), { pointerType: 'touch' });
    Object.defineProperty(event, 'target', { value: input });
    doc.dispatchEvent(event);
  };
  touch('pointerdown');
  doc.dispatchEvent(new Event('scroll'));
  touch('pointercancel'); // the browser took over the pan
  context.mock.timers.tick(1000);
  assert.deepEqual(states, [], 'nessuna scomparsa né ricomparsa: prima la barra lampeggiava a ogni scorrimento');
  // A tap that stops a fling focuses nothing.
  touch('pointerdown'); touch('pointerup');
  context.mock.timers.tick(1000);
  assert.deepEqual(states, [], 'tocco che ferma lo scorrimento: la barra resta');
  // A real tap: focus arrives, then the field is scrolled into view while the keyboard opens.
  touch('pointerdown'); touch('pointerup');
  doc.activeElement = input; doc.dispatchEvent(new Event('focusin'));
  doc.dispatchEvent(new Event('scroll'));
  assert.deepEqual(states, [true], 'con il campo attivo la barra resta nascosta');
  visual.height = 450; visual.dispatchEvent(new Event('resize'));
  context.mock.timers.tick(1000);
  assert.deepEqual(states, [true], 'tastiera confermata');
  stop();
});

test('tastiera virtuale: la barra torna anche se il viewport non recupera l’altezza di riferimento', (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const body = { tagName: 'BODY' }, input = { tagName: 'INPUT', type: 'text' };
  const doc = Object.assign(new EventTarget(), { activeElement: input as object, visibilityState: 'visible' });
  // Reference measured with the address bar hidden (915); with the bar shown again the page is 859 tall.
  const visual = Object.assign(new EventTarget(), { height: 915, width: 412, scale: 1 });
  const target = Object.assign(new EventTarget(), { innerHeight: 915, innerWidth: 412, visualViewport: visual, document: doc });
  const states: boolean[] = [];
  const confirmed: boolean[] = [];
  const stop = observeVirtualKeyboard(target as unknown as Window, (open) => states.push(open), (value) => confirmed.push(value));
  const resize = (height: number) => { visual.height = height; visual.dispatchEvent(new Event('resize')); };
  resize(503);
  assert.deepEqual(states, [true]);
  doc.activeElement = body; doc.dispatchEvent(new Event('focusout'));
  context.mock.timers.tick(0);
  resize(859);
  context.mock.timers.tick(900);
  assert.deepEqual(states, [true], 'durante la chiusura la barra resta nascosta');
  context.mock.timers.tick(200);
  assert.deepEqual(states, [true, false], 'oltre il limite di chiusura la barra ricompare');
  assert.deepEqual(confirmed, [true, false]);
  // The new reference is the page's own height: the next keyboard closes without waiting.
  doc.activeElement = input; doc.dispatchEvent(new Event('focusin')); context.mock.timers.tick(0);
  resize(480);
  doc.activeElement = body; doc.dispatchEvent(new Event('focusout')); context.mock.timers.tick(0);
  resize(859);
  assert.deepEqual(states, [true, false, true, false], 'altezza ritrovata: barra subito visibile');
  // A page in the background (task switch) does not move the reference.
  doc.visibilityState = 'hidden'; resize(1200); doc.visibilityState = 'visible';
  doc.activeElement = input; doc.dispatchEvent(new Event('focusin')); context.mock.timers.tick(0);
  resize(480);
  doc.activeElement = body; doc.dispatchEvent(new Event('focusout')); context.mock.timers.tick(0);
  resize(859);
  assert.deepEqual(states, [true, false, true, false, true, false], 'misure in background ignorate');
  resize(480);
  doc.visibilityState = 'hidden';
  resize(859);
  doc.visibilityState = 'visible';
  doc.dispatchEvent(new Event('visibilitychange'));
  assert.deepEqual(states.slice(-2), [true, false], 'la barra torna anche se il resize è avvenuto in background');
  resize(480);
  visual.height = 859;
  target.dispatchEvent(new Event('pageshow'));
  assert.deepEqual(states.slice(-2), [true, false]);
  stop();
});

test('scroll padding: altezza della barra pubblicata sul contenitore scorrevole più vicino e ripristinata', () => {
  const style = (initial: Record<string, string> = {}) => {
    const values = new Map(Object.entries(initial));
    return { values, getPropertyValue: (name: string) => values.get(name) ?? '', setProperty: (name: string, value: string) => { values.set(name, value); },
      removeProperty: (name: string) => { const old = values.get(name) ?? ''; values.delete(name); return old; } };
  };
  type Node = { parentElement: Node | null; style: ReturnType<typeof style>; overflow: string };
  const scroller: Node = { parentElement: null, style: style(), overflow: 'auto' };
  const page: Node = { parentElement: scroller, style: style(), overflow: 'visible' };
  const footer: Node = { parentElement: page, style: style(), overflow: 'visible' };
  const overflowOf = (node: unknown) => (node as Node).overflow;
  const restore = reserveScrollPadding(footer, 87.5, overflowOf);
  assert.equal(scroller.style.getPropertyValue(stickyBottomProperty), '88px');
  assert.equal(page.style.values.size, 0);
  restore();
  assert.equal(scroller.style.values.size, 0);
  scroller.style.setProperty(stickyBottomProperty, '4px');
  reserveScrollPadding(footer, 50, overflowOf)();
  assert.equal(scroller.style.getPropertyValue(stickyBottomProperty), '4px', 'valore precedente ripristinato');
  reserveScrollPadding(footer, 0, overflowOf)();
  assert.equal(scroller.style.getPropertyValue(stickyBottomProperty), '4px', 'altezza ignota: nessuna modifica');
  reserveScrollPadding({ ...footer, parentElement: null }, 50, overflowOf)();
});

test('barre di scorrimento dei dialoghi: visibili solo durante lo scorrimento', async () => {
  const { observeScrolling, scrollingAttribute } = await import('../src/theme/viewport.ts');
  let listener: ((event: Event) => void) | null = null;
  const doc = { addEventListener: (_: string, l: (event: Event) => void) => { listener = l; }, removeEventListener: () => { listener = null; } };
  const attrs = new Set<string>();
  const element = { setAttribute: (name: string) => attrs.add(name), removeAttribute: (name: string) => attrs.delete(name) };
  const stop = observeScrolling(doc as never, 20);
  listener!({ target: element } as never);
  assert.ok(attrs.has(scrollingAttribute), 'compare scorrendo');
  await new Promise((r) => setTimeout(r, 10));
  listener!({ target: element } as never);
  await new Promise((r) => setTimeout(r, 15));
  assert.ok(attrs.has(scrollingAttribute), 'resta finché si continua a scorrere');
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(!attrs.has(scrollingAttribute), 'scompare dopo la pausa');
  listener!({ target: {} } as never); // the document: ignored
  listener!({ target: element } as never);
  stop();
  assert.ok(!attrs.has(scrollingAttribute) && listener === null, 'arresto pulito');
});

test('tastiera virtuale: solo uno schermo basso cede lo spazio dell’intestazione, e lo riprende alla chiusura', () => {
  const run = (width: number, full: number, keyboard: number) => {
    const doc = Object.assign(new EventTarget(), { activeElement: { tagName: 'INPUT', type: 'text' } as object });
    const visual = Object.assign(new EventTarget(), { height: full, width, scale: 1 });
    const target = Object.assign(new EventTarget(), { innerHeight: full, innerWidth: width, visualViewport: visual, document: doc });
    const reports: [boolean, boolean][] = [];
    const stop = observeVirtualKeyboard(target as unknown as Window, () => {}, (confirmed, short) => reports.push([confirmed, short]));
    // In steps, as on iOS: one report for the whole opening.
    for (const height of [full - keyboard / 2, full - keyboard, full]) { visual.height = height; visual.dispatchEvent(new Event('resize')); }
    stop();
    return reports;
  };
  assert.deepEqual(run(915, 412, 260), [[true, true], [false, false]], 'telefono in orizzontale');
  assert.deepEqual(run(412, 915, 330), [[true, false], [false, false]], 'telefono in verticale');
  assert.deepEqual(run(360, 640, 300), [[true, false], [false, false]], 'telefono piccolo in verticale');
});

test('tastiera virtuale: gli avvisi dello stesso evento diventano un solo aggiornamento, mai dopo lo smontaggio', () => {
  const queued: (() => void)[] = [];
  const commits: { open: boolean; confirmed: boolean; short: boolean }[] = [];
  const reports = batchKeyboardReports((state) => commits.push(state), (run) => queued.push(run));
  // Opening confirmed by a resize: `open` and `confirmed` in one event, window and visual viewport both firing.
  reports.open(true); reports.confirmed(true, true); reports.open(true);
  assert.equal(queued.length, 1, 'one commit scheduled per batch');
  assert.deepEqual(commits, []);
  queued.shift()!();
  assert.deepEqual(commits, [{ open: true, confirmed: true, short: true }]);
  // Closing: the latest values win, the earlier ones of the batch are not committed.
  reports.open(false); reports.confirmed(false, false);
  queued.shift()!();
  assert.deepEqual(commits.at(-1), { open: false, confirmed: false, short: false });
  assert.equal(commits.length, 2);
  // A batch still pending when the shell unmounts is dropped.
  reports.open(true);
  reports.cancel();
  queued.shift()!();
  assert.equal(commits.length, 2);
});

test('tastiera virtuale: ogni nuovo restringimento del viewport riporta in vista il campo, la crescita no', () => {
  const queued: (() => void)[] = [];
  let reveals = 0;
  const visual = Object.assign(new EventTarget(), { height: 604, width: 390, scale: 1 });
  const target = Object.assign(new EventTarget(), { innerHeight: 844, innerWidth: 390, visualViewport: visual });
  const stop = observeViewportShrink(target as unknown as Window, () => { reveals++; }, (run) => queued.push(run));
  const resize = (height: number, on: EventTarget = visual) => { visual.height = height; on.dispatchEvent(new Event('resize')); };
  // iOS: the visual viewport keeps shrinking after the keyboard has been confirmed.
  resize(484); resize(364);
  assert.equal(queued.length, 2, 'un passo, un controllo');
  for (const run of queued.splice(0)) run();
  assert.equal(reveals, 2);
  // The same height reported by the window too, sub-pixel noise and growth: nothing to do.
  resize(364, target); resize(363.5); resize(500); resize(844);
  assert.equal(queued.length, 0);
  // A shrink measured against the latest height, not the first one.
  resize(700);
  assert.equal(queued.length, 1);
  stop();
  resize(300);
  assert.equal(queued.length, 1, 'nessun ascolto dopo la rimozione');
});

test('viewport iOS: la tastiera sposta il viewport visibile, #root lo segue; zoom e misure nascoste ignorati', () => {
  assert.equal(visibleViewportTop(null), 0, 'senza VisualViewport: in cima');
  assert.equal(visibleViewportTop({ offsetTop: 212.6, scale: 1 }), 213);
  assert.equal(visibleViewportTop({ offsetTop: -8, scale: 1 }), 0, 'rimbalzo elastico: mai sopra la pagina');
  assert.equal(visibleViewportTop({ offsetTop: 120, scale: 2 }), null, 'zoom: si tiene il valore');
  assert.equal(visibleViewportTop({ offsetTop: NaN, scale: 1 }), 0);
  const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  const visual = Object.assign(new EventTarget(), { offsetTop: 0, height: 844, scale: 1 });
  const target = Object.assign(new EventTarget(), { innerHeight: 844, visualViewport: visual, document: doc });
  const tops: number[] = [];
  const stop = observeViewportTop(target as unknown as Window, (top) => tops.push(top));
  // Safari pans the visual viewport (its own scroll event) to show a field the keyboard would cover.
  visual.offsetTop = 180;
  visual.dispatchEvent(new Event('scroll'));
  visual.dispatchEvent(new Event('resize')); // same value: not reported again
  doc.visibilityState = 'hidden';
  visual.offsetTop = 40;
  visual.dispatchEvent(new Event('scroll'));
  doc.visibilityState = 'visible';
  visual.offsetTop = 0;
  target.dispatchEvent(new Event('pageshow'));
  visual.scale = 1.5; visual.offsetTop = 300;
  visual.dispatchEvent(new Event('scroll'));
  assert.deepEqual(tops, [0, 180, 0]);
  stop();
  visual.scale = 1; visual.offsetTop = 90;
  visual.dispatchEvent(new Event('scroll'));
  assert.deepEqual(tops, [0, 180, 0]);
});

test('scala dell’interfaccia: lo zoom della pagina non è un pizzico, quello diverso sì', async () => {
  const { setPageScale } = await import('../src/theme/viewport.ts');
  try {
    setPageScale(0.75);
    assert.equal(visibleViewportHeight(900, { height: 1219.6, scale: 0.75 }), 1220, 'misura alla scala voluta dalla pagina');
    assert.equal(visibleViewportTop({ offsetTop: 40, scale: 0.75 }), 40);
    assert.equal(visibleViewportHeight(900, { height: 600, scale: 1.5 }), null, 'un pizzico resta ignorato');
    assert.equal(visibleViewportHeight(900, { height: 900, scale: 1 }), null, 'a 75 % anche scala 1 è fuori linea');
  } finally { setPageScale(1); }
  assert.equal(visibleViewportHeight(900, { height: 750, scale: 1 }), 750);
});

test('Android IME displacement follows the viewport at the interface scale', () => {
  assert.equal(androidKeyboardInset(900, 900, 1), 0);
  assert.equal(androidKeyboardInset(900, 899, 1), 0);
  assert.equal(androidKeyboardInset(900, 890, 1), 10);
  assert.equal(androidKeyboardInset(900, 600, 1), 300);
  assert.equal(androidKeyboardInset(900, 700, 1.25), 20);
  assert.equal(androidKeyboardInset(900, 720, 1.25), 0);
  assert.equal(androidKeyboardInset(0, 500, 1), 0);
});

test('Moduli a schermo: la tastiera non sposta le azioni finali', () => {
  const open = nextFormFloor(null, 411, 780, false);
  assert.deepEqual(open, { width: 411, height: 780, held: false });
  assert.deepEqual(nextFormFloor(open, 411, 780, true), open, 'il focus da solo non cambia nulla');
  const typing = nextFormFloor(open, 411, 470, true);
  assert.deepEqual(typing, { width: 411, height: 780, held: true }, 'la tastiera aperta conserva l’altezza di prima');
  const closing = nextFormFloor(typing, 411, 620, false);
  assert.equal(closing.held, true, 'dopo il blur la tastiera si chiude ancora');
  assert.deepEqual(nextFormFloor(closing, 411, 780, false), open, 'recuperata l’altezza, si misura di nuovo');
  assert.deepEqual(nextFormFloor(typing, 780, 300, true), { width: 780, height: 300, held: false }, 'rotazione: nuova misura');
  assert.deepEqual(nextFormFloor(open, 411, 600, false), { width: 411, height: 600, held: false }, 'senza campo attivo la finestra si accorcia davvero');
});

test('viewport in movimento: un attributo per transizione, tolto dopo la quiete, qualunque sia il numero di fotogrammi', () => {
  const changes: string[] = [];
  const host = { setAttribute: (name: string) => changes.push(`+${name}`), removeAttribute: (name: string) => changes.push(`-${name}`) };
  let pending: (() => void) | null = null;
  let cleared = 0;
  const timers = { set: (run: () => void) => { pending = run; return run; }, clear: () => { cleared++; pending = null; } };
  const moving = markViewportMoving(host, 200, timers);
  for (let frame = 0; frame < 30; frame++) moving.mark(); // 30 fotogrammi dell'animazione della tastiera
  assert.deepEqual(changes, [`+${viewportMovingAttribute}`], 'messo una volta sola');
  assert.equal(cleared, 29, 'ogni fotogramma rinvia la fine');
  (pending as (() => void) | null)?.();
  assert.deepEqual(changes, [`+${viewportMovingAttribute}`, `-${viewportMovingAttribute}`]);
  moving.cancel();
  assert.equal(changes.length, 2, 'annullare a riposo non tocca il documento');
  moving.mark();
  moving.cancel();
  assert.deepEqual(changes.slice(2), [`+${viewportMovingAttribute}`, `-${viewportMovingAttribute}`], 'lo smontaggio toglie l’attributo');
});

test('campo in vista: margine sopra la tastiera, e con poco spazio l’inizio del campo', () => {
  assert.equal(revealDelta({ top: 200, bottom: 248 }, 88, 400, 24, true), 0, 'già in vista');
  assert.equal(revealDelta({ top: 380, bottom: 428 }, 88, 400, 24, true), 52, 'sotto la tastiera: sale con il margine');
  assert.equal(revealDelta({ top: 40, bottom: 88 }, 88, 400, 24, true), -48, 'sotto l’intestazione');
  assert.equal(revealDelta({ top: 226, bottom: 274 }, 24, 411, 24 + 261, true), 148, 'la tastiera che deve ancora salire');
  assert.equal(revealDelta({ top: 100, bottom: 220 }, 24, 150, 24, false), 68, 'Descrizione: si ferma alla prima riga');
  assert.equal(revealDelta({ top: 116, bottom: 164 }, 104, 150, 24, true), 12, 'una riga: dal bordo superiore, senza superarlo');
});

test('spazio prestato allo scorrimento mentre la tastiera sale: solo quello che manca, mai oltre quello che resterà', () => {
  assert.equal(missingScrollRoom(300, 0, 800, 1400, 330), 0, 'a metà modulo basta lo spazio che c’è');
  assert.equal(missingScrollRoom(300, 100, 800, 1000, 330), 200, 'vicino alla fine');
  assert.equal(missingScrollRoom(300, 200, 800, 1000, 330), 300, 'già in fondo');
  assert.equal(missingScrollRoom(350, 200, 800, 1000, 330), 330, 'non più della tastiera');
  assert.equal(missingScrollRoom(-48, 200, 800, 1000, 330), 0, 'verso l’alto');
});
