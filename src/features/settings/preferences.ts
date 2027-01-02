import { parseUiScale, uiScaleDefault } from '../../theme/uiScale.ts';
import { backgroundIntensity, defaultBackground, parseBackground, parseBackgroundIntensity, type Background } from '../../theme/background.ts';
// Display preferences. Pure and storage-agnostic so they can be tested; the browser storage
// adapter lives in usePreferences.ts. Only presentation choices: never expense data.
import { accents, type Accent, type ColorMode } from '../../theme/palette.ts';
import { periods, type Period } from '../../domain/history.ts';
import type { Language } from '../../i18n/translate.ts';
import { timeFormats, type TimeFormat } from '../../domain/timeFormat.ts';
import { autoTimeZone, parseTimeZoneChoice } from '../../domain/timeZones.ts';
import { clipToLength } from '../../domain/policy.ts';
import { listTotalModes, uncheckedModes, type ListTotalMode, type UncheckedMode } from '../../domain/shoppingList.ts';
import { parseDismissedTips, type TipId } from '../../components/tipIds.ts';
import { defaultIconStyle, iconStyles, type IconStyle } from '../../components/categoryIconSets.ts';

export type ThemeChoice = 'system' | 'light' | 'dark';
export type FontChoice = 'google' | 'system';
// The page the app opens on (29 November, on request): "Nuova spesa" by default. `lists` falls back on it while the Liste page is off.
export const startPages = ['expense', 'list', 'dashboard', 'funds', 'lists'] as const;
export type StartPage = typeof startPages[number];
export const chartTypes = ['donut', 'bars', 'blocks'] as const;
export type ChartType = (typeof chartTypes)[number];
// `listUnchecked`: what a new list does with the unticked products at registration (a new list by default since 2 January 2027, on request; before, in the expense; each list keeps its own choice).
// `showArchivedLists` hides the archived lists of the Lists page,
// `showArchivedFunds` the archived funds of the Funds page, `showCancelledSubscriptions` the "Annullati" section of Abbonamenti,
// `timeFormat` how hours are written (24 or 12 hours, AM/PM), `timeZone` the clock of the notification hour ("auto" = the device's, or an IANA name).
// `showTips`: the informational tips (on by default); `dismissedTips` those closed with their cross, kept while the switch is off.
// `tourSeen`: the welcome tour was skipped or finished; it opens by itself only until then (`tourAlreadySeen` for who came before it).
// `templatesShown`: the templates (on by default, 27 December, on request). Off, Nuova spesa does not offer them and their page is grey; the saved ones stay. Not `templatesEnabled`: an older switch, off by default, still saved in many browsers.
// `tripCard`: the trip under way on top of Uscite (on by default, 27 December, on request); off, the trip opens from the menu.
// `tripPreselected`: Nuova spesa starts from the trip under way until it ends (on by default, 27 December, on request); off, it is chosen by hand each time.
// `haptics`: short vibration on the phone navigation bar, some Analisi charts, "Salva" and "Crea" (on by default; does nothing where the
// browser cannot vibrate).
// `sharedEnabled`: the shared expenses (on by default, 26 December, on request): off, their view and "Dividi" are hidden; the groups stay in the
// archive and the owner's share still counts, so no total changes with the switch.
// `subscriptionsEnabled`: the subscriptions (on by default, 27 December, on request): off, their view and "Abbonamento" in Nuova spesa are hidden; those
// saved go on being counted and announced.
// `fundsEnabled`: the "Fondi" destination and every fund field, filter and row (on by default, 26 December, on request): off, funds, movements and
// the fund of each saved record stay in the archive.
// `listsEnabled`: the "Liste" destination (on by default; off, the page is hidden and not mounted, the lists stay in the archive: 28 November, on request).
// `fastScrollbar`: the draggable bar of narrow layouts, off by default (24 December, on request). It replaces `listJumpEnabled`, on by
// default and saved with every other preference: the old value is ignored, so the bar goes off for everyone once.
// `drawerToggle`: the button that folds it, at the foot of the desktop drawer (on by default; off, the drawer is always open: 27 November, on request).
// `halfScreens` ("Apri a metà schermo", 24 November) is gone the same day, on request: the panels that open in peek do so by
// themselves (ScreenLayer `opensHalf`); a saved value is ignored.
// `avatarRing` (a ring switch around the account picture, 22 November) is gone the same day: the ring now marks the Advanced
// mode by itself; a saved value is ignored.
const legacyPeriods: Record<string, string> = { 'previous-month': 'month', quarter: 'month', year: 'calendar-year' };
export type DashboardPreferences = { userName: string; dashboardChart: ChartType; dashboardPeriod: Period; dashboardTrend: boolean; showArchivedLists: boolean; listUnchecked: UncheckedMode; listTotalMode: ListTotalMode; showArchivedFunds: boolean; showCancelledSubscriptions: boolean; showTips: boolean; dismissedTips: readonly TipId[]; tourSeen: boolean; templatesShown: boolean; tripCard: boolean; tripPreselected: boolean; haptics: boolean; drawerToggle: boolean; listsEnabled: boolean; sharedEnabled: boolean; subscriptionsEnabled: boolean; fundsEnabled: boolean; fastScrollbar: boolean; startPage: StartPage; timeFormat: TimeFormat; timeZone: string };
export type Preferences = DashboardPreferences & { theme: ThemeChoice; colorMode: ColorMode; accent: Accent; amoled: boolean; uiScale: number; background: Background; backgroundIntensity: number; backgroundIdleStop: boolean; font: FontChoice; language: Language; iconStyle: IconStyle };

// `userName`: the name shown in the account menu, the same in both modes (25 December, on request), in Advanced also in the owner's Firebase (useProfileSync); empty = "Utente".
export const maxUserNameLength = 40;

export const preferencesKey = 'nummo.preferences.v1';
// `accent`: "Grigio" (`graphite`) by default since 27 November (user's request; before "Blu"), a saved choice stays. `amoled`: true black
// in the dark theme (off by default).
// `uiScale`: the interface scale in percent, 75–125 in steps of 5 (100 by default; theme/uiScale.ts, touch devices and the Android app).
// `background`: the animation behind the glass, particles by default, `none` = plain background (the glass stays); `orbs: false` of the first version reads as `none`.
// `backgroundIdleStop`: the animation stops after 15 seconds without use, to save battery (on by default from 27 December, on request:
// at rest it kept 85% of a core busy on a phone). A saved choice stays.
// `colorMode`: "Material You" by default since 27 November (user's request; Android app 0.3.11 only, elsewhere it reads as "Palette" with "Grigio");
// "Palette" by default from 22 November (before "Monocolore"). A saved choice stays.
export const defaultPreferences: Preferences = { theme: 'system', colorMode: 'system', accent: 'graphite', amoled: false, uiScale: uiScaleDefault, background: defaultBackground, backgroundIntensity: backgroundIntensity.default, backgroundIdleStop: true, font: 'google', language: 'en', dashboardChart: 'donut', dashboardPeriod: 'month', dashboardTrend: true, showArchivedLists: true, listUnchecked: 'move', listTotalMode: 'simple', showArchivedFunds: true, showCancelledSubscriptions: true, showTips: true, dismissedTips: [], tourSeen: false, templatesShown: true, tripCard: true, tripPreselected: true, haptics: true, drawerToggle: true, listsEnabled: true, sharedEnabled: true, subscriptionsEnabled: true, fundsEnabled: true, fastScrollbar: false, startPage: 'expense', timeFormat: '24h', timeZone: autoTimeZone, iconStyle: defaultIconStyle, userName: '' };

const oneOf = <T extends string>(allowed: readonly T[], value: unknown, fallback: T): T =>
  typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;

// Untrusted input (localStorage can be edited or corrupted): every field falls back on its own.
export function parsePreferences(raw: string | null, initialLanguage: Language = defaultPreferences.language): Preferences {
  let data: unknown;
  try { data = raw ? JSON.parse(raw) : null; } catch { data = null; }
  const o = typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : {};
  return {
    theme: oneOf(['system', 'light', 'dark'], o.theme, defaultPreferences.theme),
    colorMode: oneOf(['mono', 'palette', 'system'], o.colorMode, defaultPreferences.colorMode),
    accent: oneOf(accents, o.accent, defaultPreferences.accent),
    background: parseBackground(o.background, o.orbs),
    backgroundIntensity: parseBackgroundIntensity(o.backgroundIntensity),
    backgroundIdleStop: typeof o.backgroundIdleStop === 'boolean' ? o.backgroundIdleStop : defaultPreferences.backgroundIdleStop,
    uiScale: parseUiScale(o.uiScale),
    amoled: typeof o.amoled === 'boolean' ? o.amoled : defaultPreferences.amoled,
    font: oneOf(['google', 'system'], o.font, defaultPreferences.font),
    language: oneOf(['it', 'en'], o.language, initialLanguage),
    iconStyle: oneOf(iconStyles, o.iconStyle, defaultPreferences.iconStyle),
    dashboardChart: oneOf(chartTypes, o.dashboardChart === 'ranking' ? 'bars' : o.dashboardChart, defaultPreferences.dashboardChart),
    // Periods withdrawn from the picker (4 December): "Mese scorso" and "Ultimi 3 mesi" read as the month, "Ultimi 12 mesi" as the year.
    dashboardPeriod: oneOf(periods, legacyPeriods[o.dashboardPeriod as string] ?? o.dashboardPeriod, defaultPreferences.dashboardPeriod),
    dashboardTrend: typeof o.dashboardTrend === 'boolean' ? o.dashboardTrend : defaultPreferences.dashboardTrend,
    showArchivedLists: typeof o.showArchivedLists === 'boolean' ? o.showArchivedLists : defaultPreferences.showArchivedLists,
    listTotalMode: oneOf(listTotalModes, o.listTotalMode, defaultPreferences.listTotalMode),
    listUnchecked: oneOf(uncheckedModes, o.listUnchecked, defaultPreferences.listUnchecked),
    showArchivedFunds: typeof o.showArchivedFunds === 'boolean' ? o.showArchivedFunds : defaultPreferences.showArchivedFunds,
    showCancelledSubscriptions: typeof o.showCancelledSubscriptions === 'boolean' ? o.showCancelledSubscriptions : defaultPreferences.showCancelledSubscriptions,
    showTips: typeof o.showTips === 'boolean' ? o.showTips : defaultPreferences.showTips,
    dismissedTips: parseDismissedTips(o.dismissedTips),
    tourSeen: typeof o.tourSeen === 'boolean' ? o.tourSeen : defaultPreferences.tourSeen,
    fastScrollbar: typeof o.fastScrollbar === 'boolean' ? o.fastScrollbar : defaultPreferences.fastScrollbar,
    templatesShown: typeof o.templatesShown === 'boolean' ? o.templatesShown : defaultPreferences.templatesShown,
    tripCard: typeof o.tripCard === 'boolean' ? o.tripCard : defaultPreferences.tripCard,
    tripPreselected: typeof o.tripPreselected === 'boolean' ? o.tripPreselected : defaultPreferences.tripPreselected,
    drawerToggle: typeof o.drawerToggle === 'boolean' ? o.drawerToggle : defaultPreferences.drawerToggle,
    listsEnabled: typeof o.listsEnabled === 'boolean' ? o.listsEnabled : defaultPreferences.listsEnabled,
    fundsEnabled: typeof o.fundsEnabled === 'boolean' ? o.fundsEnabled : defaultPreferences.fundsEnabled,
    subscriptionsEnabled: typeof o.subscriptionsEnabled === 'boolean' ? o.subscriptionsEnabled : defaultPreferences.subscriptionsEnabled,
    sharedEnabled: typeof o.sharedEnabled === 'boolean' ? o.sharedEnabled : defaultPreferences.sharedEnabled,
    startPage: oneOf(startPages, o.startPage, defaultPreferences.startPage),
    haptics: typeof o.haptics === 'boolean' ? o.haptics : defaultPreferences.haptics,
    timeFormat: oneOf(timeFormats, o.timeFormat, defaultPreferences.timeFormat),
    timeZone: parseTimeZoneChoice(o.timeZone),
    userName: typeof o.userName === 'string' ? clipToLength(o.userName, maxUserNameLength) : defaultPreferences.userName,
  };
}

// The preferences a change starts from: the ones saved last, which another tab may have written after this one was opened. Nothing
// readable saved: the ones in use here.
export function latestPreferences(raw: string | null, current: Preferences): Preferences {
  let data: unknown;
  try { data = raw ? JSON.parse(raw) : null; } catch { data = null; }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return current;
  return { ...parsePreferences(raw, current.language), tourSeen: typeof (data as Record<string, unknown>).tourSeen === 'boolean' ? (data as { tourSeen: boolean }).tourSeen : current.tourSeen };
}

// The welcome tour is for the first start only: a browser already in use before the tour existed (`returning`: a mode was chosen, or
// preferences were saved) has no `tourSeen` of its own and does not get it. A new one saves `false` with the choice of the mode
// (App.tsx), so a tour interrupted by closing the app is offered again.
export function tourAlreadySeen(raw: string | null, returning: boolean): boolean {
  let data: unknown;
  try { data = raw ? JSON.parse(raw) : null; } catch { data = null; }
  const saved = typeof data === 'object' && data !== null ? (data as Record<string, unknown>).tourSeen : undefined;
  return typeof saved === 'boolean' ? saved : returning || raw !== null;
}
