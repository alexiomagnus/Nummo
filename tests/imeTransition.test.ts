import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createImeAnticipation, createImeLift, imeEasing, imeFallbackEasing, imeLiftProperty, imeLiftingAttribute, imeSettleLimit, imeTravelAttribute, planImeLift } from '../src/theme/imeTransition.ts';
import { androidImeAnticipation, parseImeEasing, parseImeStart } from '../src/services/androidApp.ts';

test('tastiera Android: piano del sollevamento in apertura, chiusura e inversione', () => {
  assert.deepEqual(planImeLift(0, 300, 0), { from: 0, to: 300, growth: 0 }, 'apertura: la WebView resta intera, i fogli salgono con la tastiera');
  assert.deepEqual(planImeLift(300, 0, 300), { from: 0, to: 0, growth: 300 }, 'chiusura: la WebView cresce una volta, poi i fogli scendono');
  assert.deepEqual(planImeLift(150, 0, 0), { from: 150, to: 0, growth: 0 }, 'inversione a metà apertura: si riparte dalla tastiera');
  assert.deepEqual(planImeLift(300, 340, 300), { from: 0, to: 40, growth: 0 }, 'tastiera più alta (emoji): sale solo la differenza');
  assert.deepEqual(planImeLift(0, 300, 0, 1.25), { from: 0, to: 240, growth: 0 }, 'scala dell’interfaccia: dp in pixel CSS');
});

function host() {
  const attributes = new Set<string>();
  const style = new Map<string, string>();
  const commits: string[] = [];
  const timers: { run: () => void; ms: number; live: boolean }[] = [];
  const element = {
    setAttribute: (name: string) => { attributes.add(name); },
    removeAttribute: (name: string) => { attributes.delete(name); },
    style: { setProperty: (name: string, value: string) => { style.set(name, value); }, removeProperty: (name: string) => { style.delete(name); return ''; } },
  };
  const lift = createImeLift(element, () => commits.push(`${style.get(imeLiftProperty)}${attributes.has(imeTravelAttribute) ? ' travel' : ''}`), {
    set: (run, ms) => { const timer = { run, ms, live: true }; timers.push(timer); return timer; },
    clear: (timer) => { if (timer) (timer as { live: boolean }).live = false; },
  });
  const flush = (ms?: number) => timers.filter((timer) => timer.live && (ms === undefined || timer.ms === ms)).forEach((timer) => { timer.live = false; timer.run(); });
  return { attributes, style, commits, lift, flush };
}

test('tastiera Android: apertura con un solo ridimensionamento finale, i fogli restano fermi', () => {
  const { attributes, style, commits, lift, flush } = host();
  lift.resized(844);
  lift.start(planImeLift(0, 300, 0), 285, 'linear(0, 1)');
  assert.equal(style.get(imeLiftProperty), '300px');
  assert.ok(attributes.has(imeTravelAttribute) && attributes.has(imeLiftingAttribute));
  assert.equal(commits.at(-1), '0px', 'la transizione parte da 0, già applicato');
  assert.equal(style.get('--nummo-ime-duration'), '285ms');
  flush(335);
  assert.ok(!attributes.has(imeTravelAttribute) && attributes.has(imeLiftingAttribute), 'arrivato: transizione spenta, sollevamento ancora attivo');
  lift.end();
  lift.resized(544);
  assert.equal(style.get(imeLiftProperty), '0px', 'la WebView si restringe: lo spostamento passa al layout nello stesso evento');
  assert.ok(!attributes.has(imeLiftingAttribute), 'a riposo nessuna trasformazione');
  flush(imeSettleLimit);
  assert.equal(style.get(imeLiftProperty), '0px');
});

test('tastiera Android: chiusura, la WebView cresce dopo il messaggio e i fogli scendono con la tastiera', () => {
  const { attributes, style, commits, lift, flush } = host();
  lift.resized(544);
  lift.start(planImeLift(300, 0, 300), 250, 'linear(0, 1)');
  assert.equal(style.get(imeLiftProperty), '0px', 'prima della crescita niente si muove');
  assert.ok(!attributes.has(imeTravelAttribute));
  lift.resized(844);
  assert.ok(commits.includes('300px'), 'appena cresciuta, i fogli restano sopra la tastiera');
  assert.equal(style.get(imeLiftProperty), '0px');
  assert.ok(attributes.has(imeTravelAttribute), 'poi scendono con la curva della tastiera');
  lift.end();
  flush(300);
  assert.ok(!attributes.has(imeTravelAttribute) && !attributes.has(imeLiftingAttribute));
});

test('tastiera Android: senza il ridimensionamento atteso il sollevamento torna a riposo', () => {
  const { attributes, style, lift, flush } = host();
  lift.resized(844);
  lift.start(planImeLift(0, 300, 0), 285, 'linear');
  flush(335);
  lift.end();
  flush(imeSettleLimit);
  assert.equal(style.get(imeLiftProperty), '0px');
  assert.ok(!attributes.has(imeLiftingAttribute));
  lift.cancel();
  assert.equal(style.size, 0, 'lo smontaggio toglie tutte le proprietà');
});

test('tastiera Android: messaggi dell’app validati, curva campionata o ripiego', () => {
  assert.deepEqual(parseImeStart(0, 300.5, 0, 285, 'linear(0,0.5,1)'), { current: 0, target: 300.5, padding: 0, duration: 285, easing: 'linear(0, 0.5, 1)' });
  assert.equal(parseImeStart('0', 300, 0, 285, 'linear'), null);
  assert.equal(parseImeStart(0, 300, 0, 99999, 'linear'), null);
  assert.equal(parseImeEasing('linear(0, 1); background: red'), 'linear');
  assert.equal(parseImeEasing('cubic-bezier(0,0,1,1)'), 'linear');
  assert.equal(parseImeEasing('linear(0, 5)'), 'linear', 'valori fuori scala');
  assert.equal(imeEasing('linear(0, 1)', () => false), imeFallbackEasing, 'WebView senza linear()');
  assert.equal(imeEasing('linear(0, 1)', () => true), 'linear(0, 1)');
});

test('tastiera Android: chiusura annunciata all’app una volta, mai con un foglio sopra la tastiera', () => {
  const calls: string[] = [];
  let sheet = false;
  const ime = createImeAnticipation({ eager: (allowed) => calls.push(`eager ${allowed}`), closing: () => calls.push('closing') }, () => sheet);
  ime.left();
  assert.deepEqual(calls, [], 'nessun campo ha avuto il focus');
  ime.entered(); ime.entered(); ime.left(); ime.left();
  assert.deepEqual(calls, ['eager true', 'closing']);
  ime.entered();
  assert.deepEqual(calls.slice(2), ['eager true'], 'il focus di nuovo in un campo annulla la chiusura');
  sheet = true;
  ime.left();
  assert.equal(calls.length, 3, 'foglio aperto nel frattempo');
  ime.entered(); ime.left();
  assert.deepEqual(calls.slice(3), ['eager false']);
});

test('tastiera Android: un’app precedente rifiuta l’annuncio e non viene più chiamata', () => {
  const page = (reply: string | null) => {
    const calls: string[] = [];
    const scope: Record<string, unknown> = { navigator: { userAgent: 'x NummoBridge/1' }, prompt: (message: string) => { calls.push(message.slice(16)); return reply; } };
    scope.top = scope;
    return { scope, calls };
  };
  const old = page(null);
  const refused = androidImeAnticipation(old.scope);
  refused.eager(true); refused.closing(); refused.eager(false);
  assert.deepEqual(old.calls, ['["imeEager",true]']);
  const current = page('{"value":null}');
  const accepted = androidImeAnticipation(current.scope);
  accepted.eager(true); accepted.closing();
  assert.deepEqual(current.calls, ['["imeEager",true]', '["imeClosing"]']);
  assert.doesNotThrow(() => androidImeAnticipation({}).closing());
});
