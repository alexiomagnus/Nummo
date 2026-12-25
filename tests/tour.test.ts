import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pushBlocked, pushFailed } from '../src/features/notifications/pushMessage.ts';
import { tourAlreadySeen } from '../src/features/settings/preferences.ts';
import { placeAtBottom, placeBeside, type Box, type Place, type Size } from '../src/features/tour/tourGeometry.ts';
import { nextStep, tourSteps } from '../src/features/tour/tourSteps.ts';
import { english } from '../src/i18n/en.ts';

test('tour: solo al primo avvio, mai a chi usava già Nummo; interrotto riparte', () => {
  assert.equal(tourAlreadySeen(null, false), false, 'browser nuovo');
  assert.equal(tourAlreadySeen(null, true), true, 'modalità già scelta prima del tour');
  assert.equal(tourAlreadySeen('{"theme":"dark"}', true), true, 'preferenze salvate prima del tour');
  assert.equal(tourAlreadySeen('{"tourSeen":false}', true), false, 'interrotto');
  assert.equal(tourAlreadySeen('{"tourSeen":true}', false), true);
  for (const bad of ['{non json', '{"tourSeen":"no"}']) assert.equal(tourAlreadySeen(bad, false), true);
});

test('tour: al massimo quattro passi, quelli senza elemento saltati in entrambe le direzioni', () => {
  assert.ok(tourSteps.length <= 4);
  assert.equal(nextStep(-1, 1, [false, true, false, true]), 1);
  assert.equal(nextStep(1, 1, [false, true, false, true]), 3);
  assert.equal(nextStep(3, 1, [false, true, false, true]), null);
  assert.equal(nextStep(3, -1, [false, true, false, true]), 1);
  assert.equal(nextStep(1, -1, [false, true, false, true]), -1);
  assert.equal(nextStep(-1, 1, [false, false, false, false]), null);
});

const covers = (place: Place, panel: Size, target: Box) => {
  const height = Math.min(panel.height, place.maxHeight);
  return place.left < target.x + target.width && place.left + panel.width > target.x && place.top < target.y + target.height && place.top + height > target.y;
};

test('tour: il pannello non copre mai l’elemento e resta nello schermo', () => {
  const edges = { top: 12, bottom: 12, left: 12, right: 12 };
  const phones: Size[] = [{ width: 320, height: 568 }, { width: 390, height: 844 }];
  for (const screen of phones) {
    const panel = { width: screen.width - 24, height: 190 };
    for (const target of [{ x: 12, y: screen.height - 76, width: 80, height: 64 }, { x: 12, y: 90, width: 296, height: 90 },
      { x: 12, y: 200, width: 296, height: 200 }, { x: 260, y: 8, width: 48, height: 48 }]) {
      const place = placeAtBottom(target, panel, screen, edges, 12);
      assert.equal(covers(place, panel, target), false, JSON.stringify({ screen, target, place }));
      assert.ok(place.top >= edges.top && place.top + Math.min(panel.height, place.maxHeight) <= screen.height - edges.bottom);
    }
  }
  assert.equal(placeAtBottom(null, { width: 366, height: 300 }, phones[1]!, edges, 12).top, 844 - 12 - 300);
  const screen = { width: 1280, height: 800 }, panel = { width: 340, height: 190 };
  for (const target of [{ x: 12, y: 150, width: 220, height: 56 }, { x: 1216, y: 8, width: 48, height: 48 }, { x: 100, y: 10, width: 1150, height: 100 }]) {
    const place = placeBeside(target, panel, screen, edges, 12);
    assert.equal(covers(place, panel, target), false, JSON.stringify({ target, place }));
    assert.ok(place.left >= 12 && place.left + panel.width <= 1268 && place.top >= 12 && place.top + panel.height <= 788);
  }
});

test('tour e Impostazioni: motivi delle notifiche per piattaforma, tutti tradotti', () => {
  assert.equal(pushBlocked('supported', 'off', false), null);
  assert.equal(pushBlocked('supported', null, false), null);
  assert.match(pushBlocked('needs-install', 'off', false)!, /schermata Home/);
  assert.match(pushBlocked('supported', 'denied', true)!, /Android/);
  assert.match(pushBlocked('supported', 'denied', false)!, /browser/);
  assert.equal(pushFailed(null), null);
  const texts = [...tourSteps.flatMap((step) => [step.title, step.text]), pushFailed('browser')!, pushFailed('service')!,
    ...(['unsupported', 'needs-install', 'unconfigured'] as const).map((support) => pushBlocked(support, 'off', false)!),
    pushBlocked('supported', 'denied', true)!, pushBlocked('supported', 'denied', false)!,
    'Permesso non concesso. Puoi attivarle quando vuoi dalle Impostazioni.', 'Promemoria, riepiloghi e rinnovi. Puoi cambiare idea dalle Impostazioni.',
    'Promemoria e riepiloghi su questo dispositivo.'];
  for (const text of texts) assert.ok(Object.hasOwn(english, text), text);
});
