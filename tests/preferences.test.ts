import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultPreferences, latestPreferences, parsePreferences } from '../src/features/settings/preferences.ts';
import { tipIds, tipVisible } from '../src/components/tipIds.ts';

test('preferenze: assenti o corrotte → predefinite', () => {
  assert.deepEqual(parsePreferences(null), defaultPreferences);
  assert.deepEqual(parsePreferences('{non json'), defaultPreferences);
  assert.deepEqual(parsePreferences('[1,2]'), defaultPreferences);
});

test('preferenze: campi validi mantenuti, invalidi sostituiti uno per uno', () => {
  const parsed = parsePreferences(JSON.stringify({ theme: 'dark', colorMode: 'palette', accent: 'neon', font: 'system' }));
  assert.deepEqual(parsed, { ...defaultPreferences, theme: 'dark', colorMode: 'palette', font: 'system' });
});

test('lingua: fallback inglese o locale e precedenza della scelta salvata', () => {
  assert.equal(parsePreferences('{"language":"en"}', 'it').language, 'en');
  assert.equal(parsePreferences('{"language":"it"}', 'en').language, 'it');
  assert.equal(parsePreferences('{"language":"fr","theme":"dark"}').language, 'en');
  assert.equal(parsePreferences('{"theme":"dark"}', 'it').language, 'it');
});

test('dashboard: vecchie preferenze usano ciambella e mese corrente', () => {
  const parsed = parsePreferences('{"theme":"dark","language":"en"}');
  assert.equal(parsed.dashboardChart, 'donut');
  assert.equal(parsed.dashboardPeriod, 'month');
  assert.equal(parsed.theme, 'dark');
  assert.equal(parsed.language, 'en');
});
test('dashboard: grafico e periodi sopravvivono al salvataggio e alla rilettura', () => {
  for (const dashboardChart of ['donut', 'blocks', 'bars'] as const) {
    for (const dashboardPeriod of ['week', 'month', 'calendar-year'] as const) {
      const saved = { ...defaultPreferences, language: 'en', dashboardChart, dashboardPeriod };
      assert.deepEqual(parsePreferences(JSON.stringify(saved)), saved);
    }
  }
  // "Ultimi 6 mesi" was removed on 15 November: a saved choice falls back to the default period.
  assert.equal(parsePreferences(JSON.stringify({ ...defaultPreferences, dashboardPeriod: 'previous-month' })).dashboardPeriod, 'month', 'Mese scorso salvato da versioni precedenti');
  assert.equal(parsePreferences(JSON.stringify({ ...defaultPreferences, dashboardPeriod: 'quarter' })).dashboardPeriod, 'month', 'Ultimi 3 mesi tolto dal selettore');
  assert.equal(parsePreferences(JSON.stringify({ ...defaultPreferences, dashboardPeriod: 'year' })).dashboardPeriod, 'calendar-year', 'Ultimi 12 mesi tolto dal selettore');
  assert.equal(parsePreferences(JSON.stringify({ ...defaultPreferences, dashboardPeriod: 'half-year' })).dashboardPeriod, defaultPreferences.dashboardPeriod);
});
test('dashboard: valori corrotti ripristinati separatamente senza perdere le altre scelte', () => {
  const invalidChart = parsePreferences('{"dashboardChart":"pie","dashboardPeriod":"calendar-year","accent":"amber"}');
  assert.equal(invalidChart.dashboardChart, 'donut');
  assert.equal(invalidChart.dashboardPeriod, 'calendar-year');
  assert.equal(invalidChart.accent, 'amber');
  const invalidPeriod = parsePreferences('{"dashboardChart":"blocks","dashboardPeriod":null}');
  assert.equal(invalidPeriod.dashboardChart, 'blocks');
  assert.equal(invalidPeriod.dashboardPeriod, 'month');
});


test('dashboard: scelte Blocchi già salvate conservate, Barre selezionabile senza cambiare periodo o lingua', () => {
  const blocks = parsePreferences('{"dashboardChart":"blocks","dashboardPeriod":"week","language":"en"}');
  assert.equal(blocks.dashboardChart, 'blocks');
  const bars = parsePreferences(JSON.stringify({ ...blocks, dashboardChart: 'bars' }));
  assert.equal(bars.dashboardChart, 'bars');
  assert.equal(bars.dashboardPeriod, 'week');
  assert.equal(bars.language, 'en');
});

test('icone: predefinito colorato, valori invalidi tornano colorato, una scelta salvata resta', () => {
  assert.equal(defaultPreferences.iconStyle, 'colorful');
  assert.equal(parsePreferences('{"theme":"dark","language":"en"}').iconStyle, 'colorful');
  assert.equal(parsePreferences('{"iconStyle":"neon","theme":"dark"}').iconStyle, 'colorful');
  assert.equal(parsePreferences('{"iconStyle":null}').iconStyle, 'colorful');
  assert.equal(parsePreferences('{"iconStyle":"minimal"}').iconStyle, 'minimal');
});
test('icone: lo stile colorato sopravvive al salvataggio e non altera le altre scelte', () => {
  const saved = { ...defaultPreferences, iconStyle: 'colorful' as const, theme: 'dark' as const, language: 'en' as const, dashboardChart: 'bars' as const };
  assert.deepEqual(parsePreferences(JSON.stringify(saved)), saved);
  assert.equal(parsePreferences('{"iconStyle":"colorful","accent":"nope"}').accent, defaultPreferences.accent);
});

test('dashboard: preferenza Classifica migra a Barre', () => {
  assert.equal(parsePreferences('{"dashboardChart":"ranking","dashboardPeriod":"year"}').dashboardChart, 'bars');
});

test('dashboard: andamento visibile di base, scelta booleana conservata, valori non validi ripristinati', () => {
  assert.equal(defaultPreferences.dashboardTrend, true);
  assert.equal(parsePreferences('{"theme":"dark"}').dashboardTrend, true);
  assert.equal(parsePreferences('{"dashboardTrend":false}').dashboardTrend, false);
  for (const bad of ['"false"', '0', 'null', '[]']) assert.equal(parsePreferences(`{"dashboardTrend":${bad},"accent":"amber"}`).dashboardTrend, true);
  const saved = { ...defaultPreferences, dashboardTrend: false, dashboardChart: 'bars' as const };
  assert.deepEqual(parsePreferences(JSON.stringify(saved)), saved);
});

test('budget sempre visibili: la vecchia scelta "showGeneralBudget" salvata viene ignorata', () => {
  const parsed = parsePreferences('{"showGeneralBudget":false,"dashboardTrend":false}');
  assert.equal('showGeneralBudget' in parsed, false);
  assert.equal(parsed.dashboardTrend, false);
});

test('liste archiviate: visibili di base, solo booleani accettati, scelta conservata', () => {
  assert.equal(defaultPreferences.showArchivedLists, true);
  assert.equal(parsePreferences('{"dashboardTrend":false}').showArchivedLists, true); // preferenze salvate prima della scelta
  assert.equal(parsePreferences('{"showArchivedLists":false}').showArchivedLists, false);
  for (const bad of ['"false"', '0', 'null']) assert.equal(parsePreferences(`{"showArchivedLists":${bad}}`).showArchivedLists, true);
  const saved = { ...defaultPreferences, showArchivedLists: false };
  assert.deepEqual(parsePreferences(JSON.stringify(saved)), saved);
});

test('fondi archiviati: visibili di base, solo booleani accettati, scelta conservata', () => {
  assert.equal(defaultPreferences.showArchivedFunds, true);
  assert.equal(parsePreferences('{"showArchivedLists":false}').showArchivedFunds, true); // preferenze salvate prima della scelta
  assert.equal(parsePreferences('{"showArchivedFunds":false}').showArchivedFunds, false);
  // "Filtra per fondo" was removed (the filter is always there): a saved value is ignored.
  assert.equal('showFundFilter' in parsePreferences('{"showFundFilter":false}'), false);
  for (const bad of ['"false"', '0', 'null']) assert.equal(parsePreferences(`{"showArchivedFunds":${bad}}`).showArchivedFunds, true);
  assert.equal(defaultPreferences.showCancelledSubscriptions, true);
  assert.equal(parsePreferences('{"showCancelledSubscriptions":false}').showCancelledSubscriptions, false);
  for (const bad of ['"false"', '0', 'null']) assert.equal(parsePreferences(`{"showCancelledSubscriptions":${bad}}`).showCancelledSubscriptions, true);
  const saved = { ...defaultPreferences, showArchivedFunds: false };
  assert.deepEqual(parsePreferences(JSON.stringify(saved)), saved);
});

test('preferenze: vibrazione accesa di base, solo booleani, scelta conservata', () => {
  assert.equal(defaultPreferences.haptics, true);
  assert.equal(parsePreferences('{}').haptics, true);
  for (const bad of ['"false"', '0', 'null']) assert.equal(parsePreferences(`{"haptics":${bad}}`).haptics, true);
  assert.equal(parsePreferences('{"haptics":false}').haptics, false);
  const saved = { ...defaultPreferences, haptics: false };
  assert.deepEqual(parsePreferences(JSON.stringify(saved)), saved);
});

test('preferenze: l’anello dell’avatar non è più una preferenza, un valore salvato si ignora', () => {
  assert.equal('avatarRing' in defaultPreferences, false);
  assert.equal('avatarRing' in parsePreferences('{"avatarRing":true}'), false);
});

test('preferenze: "Material You" predefinito dal 27 novembre (senza i colori di sistema vale "Palette"), una scelta salvata resta', () => {
  assert.equal(defaultPreferences.colorMode, 'system');
  assert.equal(parsePreferences('{}').colorMode, 'system');
  assert.equal(parsePreferences('{"colorMode":"palette"}').colorMode, 'palette');
  assert.equal(parsePreferences('{"colorMode":"mono"}').colorMode, 'mono');
});

test('"Apri a metà schermo" tolto: un valore salvato si ignora', () => {
  assert.equal('halfScreens' in defaultPreferences, false);
  assert.equal('halfScreens' in parsePreferences(JSON.stringify({ halfScreens: true })), false);
});

test('animazione dello sfondo: sei scelte, "Particelle" di base, il vecchio interruttore spento vale "Nessuna"', async () => {
  const { parseBackground, backgrounds } = await import('../src/theme/background.ts');
  assert.deepEqual(backgrounds, ['particles', 'rings', 'circles', 'space', 'snow', 'none']);
  assert.equal(parseBackground(undefined, undefined), 'particles');
  assert.equal(parseBackground('snow', true), 'snow');
  assert.equal(parseBackground(undefined, false), 'none');
  assert.equal(parseBackground('rain', undefined), 'particles');
});

test('pausa dello sfondo: l’attributo resta finché l’ultima pausa non è rilasciata, una volta sola', async () => {
  const { pauseBackground, backgroundPausedAttribute } = await import('../src/theme/background.ts');
  const log: string[] = [];
  const host = { setAttribute: (name: string) => log.push(`+${name}`), removeAttribute: (name: string) => log.push(`-${name}`) };
  const first = pauseBackground(host);
  const second = pauseBackground(host);
  assert.deepEqual(log, [`+${backgroundPausedAttribute}`]);
  first();
  first(); // a second release of the same pause must not end another one
  assert.deepEqual(log, [`+${backgroundPausedAttribute}`]);
  second();
  assert.deepEqual(log, [`+${backgroundPausedAttribute}`, `-${backgroundPausedAttribute}`]);
  pauseBackground(host)();
  assert.deepEqual(log.slice(2), [`+${backgroundPausedAttribute}`, `-${backgroundPausedAttribute}`]);
});

test('intensità dello sfondo: valore predefinito, zero persistito e input invalidi', () => {
  assert.equal(parsePreferences(null).backgroundIntensity, 40);
  assert.equal(parsePreferences('{"background":"snow","backgroundIntensity":0}').backgroundIntensity, 0);
  assert.equal(parsePreferences('{"backgroundIntensity":63}').backgroundIntensity, 65);
  assert.equal(parsePreferences('{"backgroundIntensity":101}').backgroundIntensity, 40);
  assert.equal(parsePreferences('{"backgroundIntensity":"25"}').backgroundIntensity, 40);
});

test('Material You: palette di sistema validate, schema dai toni, senza palette vale "Palette" con "Grigio"', async () => {
  const { androidSystemColors, systemPaletteNames, systemToneKeys } = await import('../src/services/androidApp.ts');
  const { buildScheme, accentSwatches, setSystemColors, hasSystemColors, contrastRatio } = await import('../src/theme/palette.ts');
  const tones = Object.fromEntries(systemToneKeys.map((key, i) => [key, `#${(i * 20).toString(16).padStart(2, '0').repeat(3)}`]));
  const palettes = Object.fromEntries(systemPaletteNames.map((name) => [name, tones]));
  const bridge = (json: string) => ({ NummoAndroid: { haptic() {}, setSystemBars() {}, saveFile() {}, canAuthenticate() {}, authenticate() {}, cancelAuthentication() {}, systemColors: () => json } });
  assert.ok(androidSystemColors(bridge(JSON.stringify(palettes))));
  assert.equal(androidSystemColors(bridge('')), null);
  assert.equal(androidSystemColors(bridge(JSON.stringify({ ...palettes, a1: { ...tones, 500: 'red' } }))), null);
  assert.equal(androidSystemColors({}), null);
  // Without system palettes "Material You" is "Palette" and keeps the accent the user picked (28 November: it was forced to
  // graphite, so every dot was grey and choosing a colour did nothing).
  assert.deepEqual(buildScheme('mint', 'system', true), buildScheme('mint', 'palette', true));
  assert.deepEqual(accentSwatches('mint', 'system', true), accentSwatches('mint', 'palette', true));
  assert.equal(accentSwatches('mint', 'system', true).length, 3);
  const fallback = buildScheme('graphite', 'palette', true);
  setSystemColors(androidSystemColors(bridge(JSON.stringify(palettes))));
  try {
    assert.equal(hasSystemColors(), true);
    for (const dark of [false, true]) {
      const scheme = buildScheme('graphite', 'system', dark);
      assert.notDeepEqual(scheme, fallback);
      assert.ok(contrastRatio(scheme.onSurface, scheme.surface) >= 4.5);
    }
  } finally { setSystemColors(null); }
});

test('pagina Liste: accesa di base, spenta solo con un booleano salvato', () => {
  assert.equal(defaultPreferences.listsEnabled, true);
  assert.equal(parsePreferences('{}').listsEnabled, true);
  for (const bad of ['"false"', '0', 'null']) assert.equal(parsePreferences(`{"listsEnabled":${bad}}`).listsEnabled, true);
  assert.equal(parsePreferences('{"listsEnabled":false}').listsEnabled, false);
});

test('spese condivise: accese di base, anche con preferenze già salvate, spente solo con un booleano', () => {
  assert.equal(defaultPreferences.sharedEnabled, true);
  assert.equal(parsePreferences('{"listsEnabled":false}').sharedEnabled, true);
  for (const bad of ['"false"', '0', 'null']) assert.equal(parsePreferences(`{"sharedEnabled":${bad}}`).sharedEnabled, true);
  assert.equal(parsePreferences('{"sharedEnabled":false}').sharedEnabled, false);
});

test('pagina Fondi: accesa di base, anche con preferenze già salvate, spenta solo con un booleano', () => {
  assert.equal(defaultPreferences.fundsEnabled, true);
  assert.equal(parsePreferences('{"listsEnabled":false}').fundsEnabled, true);
  for (const bad of ['"false"', '0', 'null']) assert.equal(parsePreferences(`{"fundsEnabled":${bad}}`).fundsEnabled, true);
  assert.equal(parsePreferences('{"fundsEnabled":false}').fundsEnabled, false);
});

test('pagina iniziale: Nuova spesa di default, valori sconosciuti ignorati', () => {
  assert.equal(defaultPreferences.startPage, 'expense');
  assert.equal(parsePreferences('{}').startPage, 'expense');
  for (const bad of ['"settings"', '0', 'null']) assert.equal(parsePreferences(`{"startPage":${bad}}`).startPage, 'expense');
  for (const page of ['expense', 'list', 'dashboard', 'funds', 'lists']) assert.equal(parsePreferences(`{"startPage":"${page}"}`).startPage, page);
});

test('prodotti non acquistati: include di base, solo i tre modi accettati', () => {
  assert.equal(defaultPreferences.listUnchecked, 'include');
  assert.equal(parsePreferences('{"dashboardTrend":false}').listUnchecked, 'include'); // preferenze salvate prima della scelta
  for (const mode of ['include', 'move']) assert.equal(parsePreferences(`{"listUnchecked":"${mode}"}`).listUnchecked, mode);
  for (const bad of ['"leave"', '"all"', '0', 'null', 'true']) assert.equal(parsePreferences(`{"listUnchecked":${bad}}`).listUnchecked, 'include');
});

test('arresto dello sfondo a riposo: acceso di base, una scelta salvata resta', () => {
  assert.equal(defaultPreferences.backgroundIdleStop, true);
  assert.equal(parsePreferences('{"background":"snow","backgroundIntensity":60}').backgroundIdleStop, true);
  assert.equal(parsePreferences(JSON.stringify({ ...defaultPreferences, backgroundIdleStop: false })).backgroundIdleStop, false);
  for (const bad of ['"true"', '1', 'null']) assert.equal(parsePreferences(`{"backgroundIdleStop":${bad}}`).backgroundIdleStop, true);
});

test('scorrimento rapido: spento di base e per chi aveva salvato la vecchia preferenza, poi vale la scelta', () => {
  assert.equal(parsePreferences(null).fastScrollbar, false);
  assert.equal(parsePreferences('{"listJumpEnabled":true}').fastScrollbar, false);
  assert.equal(parsePreferences('{"listJumpEnabled":true,"fastScrollbar":true}').fastScrollbar, true);
});

test('suggerimenti: visibile = interruttore acceso e ID non chiuso; l’interruttore non tocca i chiusi', () => {
  assert.equal(defaultPreferences.showTips, true);
  assert.deepEqual(parsePreferences('{}').dismissedTips, []);
  const [first, second] = tipIds;
  assert.equal(tipVisible(true, [], first), true);
  assert.equal(tipVisible(true, [first], first), false);
  assert.equal(tipVisible(true, [first], second), true);
  for (const dismissed of [[], [first]]) assert.equal(tipVisible(false, dismissed, first), false);
  const saved = { ...defaultPreferences, showTips: false, dismissedTips: [first] };
  assert.deepEqual(parsePreferences(JSON.stringify(saved)), saved);
  assert.deepEqual(parsePreferences(JSON.stringify({ ...saved, showTips: true })).dismissedTips, [first]);
});

test('suggerimenti: valori corrotti, ID sconosciuti e ripetuti scartati; ID pubblicati stabili', () => {
  for (const bad of ['"funds.income-split"', 'null', '{}', '3']) assert.deepEqual(parsePreferences(`{"dismissedTips":${bad}}`).dismissedTips, []);
  assert.deepEqual(parsePreferences('{"dismissedTips":["x",7,"expenses.threshold","expenses.threshold"]}').dismissedTips, ['expenses.threshold']);
  for (const bad of ['"false"', '0', 'null']) assert.equal(parsePreferences(`{"showTips":${bad}}`).showTips, true);
  assert.deepEqual(parsePreferences('{"dismissedTips":["lists.types","backup.regular"]}').dismissedTips, ['backup.regular'], 'consiglio ritirato');
  for (const id of ['funds.income-split', 'categories.chart-limit', 'expenses.threshold', 'backup.regular']) assert.ok((tipIds as readonly string[]).includes(id), id);
});

test('nome nel menu: vuoto di base, testo valido conservato e limitato', () => {
  assert.equal(parsePreferences(null).userName, '');
  assert.equal(parsePreferences('{"userName":"Ada"}').userName, 'Ada');
  assert.equal(parsePreferences('{"userName":7}').userName, '');
  assert.equal(parsePreferences(JSON.stringify({ userName: 'a'.repeat(90) })).userName.length, 40);
});

test('templates: accesi di base, scelta conservata; il vecchio `templatesEnabled` non li spegne', () => {
  assert.equal(defaultPreferences.tripPreselected, true);
  assert.equal(parsePreferences('{"tripPreselected":false}').tripPreselected, false);
  assert.equal(parsePreferences('{"tripPreselected":1}').tripPreselected, true);
  assert.equal(defaultPreferences.templatesShown, true);
  assert.equal(parsePreferences('{"templatesShown":false}').templatesShown, false);
  for (const raw of ['{"templatesEnabled":false}', '{"templatesShown":"no"}']) assert.equal(parsePreferences(raw).templatesShown, true);
});

test('due schede: una modifica parte dalle preferenze salvate per ultime, non dalla copia in memoria', () => {
  const memory = { ...defaultPreferences, language: 'it' as const, tourSeen: true };
  const other = JSON.stringify({ ...memory, theme: 'dark', fundsEnabled: false });
  assert.deepEqual({ ...latestPreferences(other, memory), haptics: false }, { ...memory, theme: 'dark', fundsEnabled: false, haptics: false });
  // Nothing saved, or damaged: what is in use stays, instead of the defaults.
  for (const raw of [null, '{rotto', '[1]', '"x"']) assert.equal(latestPreferences(raw, memory), memory);
  // Saved by a version without the tour or the language: both as in use here.
  const old = latestPreferences('{"theme":"dark"}', memory);
  assert.equal(old.tourSeen, true); assert.equal(old.language, 'it');
});
