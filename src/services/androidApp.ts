// Nummo's Android app (`android/`, 22 November, user's request): a WebView around the published site that exposes a small
// native bridge (older APKs expose `window.NummoAndroid`). It exists for what a page cannot do in Chrome: haptics through Android's touch
// feedback (`performHapticFeedback`, which keeps working on silent and in Do Not Disturb, unlike `navigator.vibrate`), the
// colour of the system bars (an installed web app gets the manifest's fixed `theme_color`), saving a file (a WebView has
// no downloads), the device's own unlock (`BiometricPrompt`: WebAuthn is not available in a WebView) and, from the app's
// version 0.2.0, Google sign-in (Credential Manager: Google refuses its sign-in page inside a WebView), for Advanced mode.
// Absent in every browser: each caller keeps its web path, unchanged. This is the only module that knows the bridge.

export type AndroidOutcome = 'ok' | 'cancelled' | 'unavailable' | 'error';

export type AndroidBridge = {
  haptic(kind: string): void;
  setSystemBars(color: string, dark: boolean): void;
  saveFile(name: string, mime: string, content: string): void;
  canAuthenticate(): boolean;
  authenticate(id: string): void;
  cancelAuthentication(id: string): void;
};

// Optional methods of later versions of the app: an older app without them stays recognised by the core above.
type AndroidGoogleSignIn = {
  // The Firebase project whose OAuth clients the app is registered with.
  googleProject(): string;
  googleClientId?(): string;
  googleSignIn(id: string): void;
  googleSignOut(): void;
};

// Optional too (version 0.3.0): system notifications as local Android notifications (no Web Push in a WebView). The page
// sends the same reminder times as to the push service; the app shows them with the service worker's words.
type AndroidNotifications = {
  notificationStatus(): string;
  requestNotifications(id: string): void;
  scheduleNotifications(lang: string, jobs: string): boolean;
  disableNotifications(): void;
  testNotification(lang: string, delaySeconds: number): void;
  takeSnoozes(): string;
  openNotificationSettings(): void;
};

const methods = ['haptic', 'setSystemBars', 'saveFile', 'canAuthenticate', 'authenticate', 'cancelAuthentication'] as const;
const signInMethods = ['googleProject', 'googleSignIn', 'googleSignOut'] as const;
const notificationMethods = ['notificationStatus', 'requestNotifications', 'scheduleNotifications', 'disableNotifications',
  'testNotification', 'takeSnoozes', 'openNotificationSettings'] as const;

type Scope = {
  NummoAndroid?: unknown;
  top?: unknown;
  navigator?: { userAgent?: string };
  prompt?: (message: string, defaultValue?: string) => string | null;
  nummoAndroidResult?: (id: string, outcome: string, value?: unknown) => void;
  nummoAndroidSpeech?: (id: string, kind: string, value: unknown) => void;
  nummoAndroidUpdate?: (id: string, received: unknown, total: unknown) => void;
};

const bridgeMethods = [...methods, ...signInMethods, ...notificationMethods, 'appVersion', 'topInset',
  'googleClientId', 'bottomInset', 'viewportHeight', 'navigationInset', 'systemColors', 'appIcon', 'setAppIcon', 'canInstallUpdates',
  'allowUpdateInstalls', 'updateDownload', 'updateCancel', 'updateInstall', 'imeTransitions', 'imeEager', 'imeClosing', 'setThemeMode', 'setLockEnabled', 'saveFileResult', 'dictate', 'startDictation', 'endDictation'] as const;
const originBoundBridges = new WeakMap<Scope, AndroidBridge>();

// The current APK advertises the origin-checked protocol. Previous APKs still use the injected methods.
export function androidBridge(scope: unknown = globalThis): AndroidBridge | undefined {
  if (typeof scope !== 'object' || scope === null) return undefined;
  const page = scope as Scope;
  if (page.top && page.top !== page) return undefined;
  if (page.top === page && /(?:^| )NummoBridge\/1(?: |$)/.test(page.navigator?.userAgent ?? '') && typeof page.prompt === 'function') {
    const previous = originBoundBridges.get(page);
    if (previous) return previous;
    const bridge = Object.fromEntries(bridgeMethods.map((method) => [method, (...args: unknown[]) => {
      // Chromium truncates prompt messages. The file content travels in the default value on supported APKs.
      const fileInDefault = method === 'saveFile' && /(?:^| )NummoFile\/1(?: |$)/.test(page.navigator?.userAgent ?? '');
      const request = 'nummo-bridge-v1:' + JSON.stringify([method, ...(fileInDefault ? args.slice(0, 2) : args)]);
      if (method === 'saveFileResult') {
        if (page.prompt!('nummo-bridge-v1:' + JSON.stringify([method, ...args.slice(0, 3)]), args[3] as string) === null) throw new Error('Impossibile avviare il salvataggio del file.');
        return null;
      }
      const reply = fileInDefault ? page.prompt!(request, args[2] as string) : page.prompt!(request);
      if (reply === null) throw new Error(method === 'saveFile'
        ? fileInDefault ? 'Impossibile avviare il salvataggio del file.' : 'Impossibile esportare il file. Aggiorna l’app Android e riprova.'
        : 'Android bridge unavailable');
      return JSON.parse(reply).value;
    }])) as AndroidBridge;
    originBoundBridges.set(page, bridge);
    return bridge;
  }
  const value = page.NummoAndroid;
  if (typeof value !== 'object' || value === null) return undefined;
  const record = value as Record<string, unknown>;
  return methods.every((name) => typeof record[name] === 'function') ? value as AndroidBridge : undefined;
}

export function inAndroidApp(scope: unknown = globalThis): boolean {
  return androidBridge(scope) !== undefined;
}

// A personal Firebase project can explicitly authorize the app's OAuth web client. Older APKs only support their own project.
export function androidGoogleSignIn(projectId: string, scope: unknown = globalThis, externalProject = false): (AndroidBridge & AndroidGoogleSignIn) | undefined {
  const bridge = androidBridge(scope);
  if (!bridge) return undefined;
  const record = bridge as unknown as Record<string, unknown>;
  if (!signInMethods.every((name) => typeof record[name] === 'function')) return undefined;
  const full = bridge as AndroidBridge & AndroidGoogleSignIn;
  try {
    const registered = full.googleProject();
    if (!registered || !projectId) return undefined;
    if (registered === projectId) return full;
    return externalProject && !projectId.startsWith('demo-') && androidGoogleClientId(scope) ? full : undefined;
  } catch { return undefined; }
}

// Only the public client ID is exposed, never a secret or a user token. Missing methods on old APKs are expected.
export function androidGoogleClientId(scope: unknown = globalThis): string | null {
  const bridge = androidBridge(scope) as (AndroidBridge & Partial<AndroidGoogleSignIn>) | undefined;
  if (!bridge || !signInMethods.every((method) => typeof bridge[method] === 'function')) return null;
  try {
    const value = bridge.googleProject?.() ? bridge.googleClientId?.() : null;
    return typeof value === 'string' && /^\d+-[a-z0-9-]+\.apps\.googleusercontent\.com$/.test(value) ? value : null;
  } catch { return null; }
}

export function androidNotifications(scope: unknown = globalThis): (AndroidBridge & AndroidNotifications) | undefined {
  const bridge = androidBridge(scope);
  if (!bridge) return undefined;
  const record = bridge as unknown as Record<string, unknown>;
  return notificationMethods.every((name) => typeof record[name] === 'function') ? bridge as AndroidBridge & AndroidNotifications : undefined;
}

// Optional too (version 0.3.5): the app's version for the "Info" page. Only the APK has one to show; an app without the method
// (0.3.4 and earlier), a browser or an installed web app give null. Validated: a short dotted name and a positive build number.
type AndroidAppVersion = { name: string; code: number };
export function androidAppVersion(scope: unknown = globalThis): AndroidAppVersion | null {
  const bridge = androidBridge(scope) as (AndroidBridge & { appVersion?: unknown }) | undefined;
  if (!bridge || typeof bridge.appVersion !== 'function') return null;
  try {
    const value: unknown = JSON.parse(String((bridge.appVersion as () => unknown).call(bridge)));
    const { name, code } = (value ?? {}) as { name?: unknown; code?: unknown };
    return typeof name === 'string' && /^\d{1,4}(\.\d{1,4}){0,3}$/.test(name) && Number.isSafeInteger(code) && (code as number) > 0
      ? { name, code: code as number } : null;
  } catch { return null; }
}

// Optional too (version 0.3.11, 27 November, on request): Material You, the system's tonal palettes (Android 12+). Five palettes
// (accent 1, 2, 3, neutral 1, 2) of the thirteen tones of Android's resources, every value a #RRGGBB; anything else gives null
// (an older app, Android 11, a browser): the page then offers no Material You.
export const systemToneKeys = ['0', '10', '50', '100', '200', '300', '400', '500', '600', '700', '800', '900', '1000'] as const;
export const systemPaletteNames = ['a1', 'a2', 'a3', 'n1', 'n2'] as const;
export type SystemColors = Record<(typeof systemPaletteNames)[number], Record<(typeof systemToneKeys)[number], string>>;
export function androidSystemColors(scope: unknown = globalThis): SystemColors | null {
  const bridge = androidBridge(scope) as (AndroidBridge & { systemColors?: unknown }) | undefined;
  if (!bridge || typeof bridge.systemColors !== 'function') return null;
  try {
    const raw = String((bridge.systemColors as () => unknown).call(bridge));
    if (raw === '') return null;
    const value = JSON.parse(raw) as Record<string, Record<string, unknown> | undefined>;
    for (const name of systemPaletteNames) for (const tone of systemToneKeys) {
      const color = value[name]?.[tone];
      if (typeof color !== 'string' || !/^#[0-9A-Fa-f]{6}$/.test(color)) return null;
    }
    return value as unknown as SystemColors;
  } catch { return null; }
}

// Optional too (version 0.3.6, 27 November, on request): updates of the app from the repository's GitHub Releases
// (Updater.kt). The app downloads the APK of a release (only from this repository's downloads), checks its SHA-256 when the
// release gives one, its package, its version and that it is signed with the same key as the installed app, then hands it to
// Android's installer, which always asks the user to confirm. Android's "install unknown apps" permission for Nummo is
// asked by opening its settings page. An older app (0.3.5) has none of this: the page opens the release on GitHub instead.
export type AndroidUpdater = {
  canInstallUpdates(): boolean;
  allowUpdateInstalls(id: string): void;
  updateDownload(id: string, url: string, sha256: string, sha256Url: string, size: number): void;
  updateCancel(id: string): void;
  updateInstall(id: string): void;
};
const updaterMethods = ['canInstallUpdates', 'allowUpdateInstalls', 'updateDownload', 'updateCancel', 'updateInstall'] as const;

export function androidUpdater(scope: unknown = globalThis): (AndroidBridge & AndroidUpdater) | undefined {
  const bridge = androidBridge(scope);
  if (!bridge) return undefined;
  const record = bridge as unknown as Record<string, unknown>;
  return updaterMethods.every((name) => typeof record[name] === 'function') ? bridge as AndroidBridge & AndroidUpdater : undefined;
}

// Why a download failed (Updater.kt): network, integrity (SHA-256 differs), signature (another key), package (another app),
// version (not newer than the installed one), storage (no room), or anything else.
export type UpdateFailure = 'network' | 'integrity' | 'signature' | 'package' | 'version' | 'storage' | 'error';
const failures: readonly UpdateFailure[] = ['network', 'integrity', 'signature', 'package', 'version', 'storage', 'error'];
type UpdateDownloadResult = { outcome: 'ok' } | { outcome: 'cancelled' } | { outcome: 'error'; reason: UpdateFailure };
type UpdateDownload = { url: string; sha256: string | null; sha256Url: string | null; size: number };

const progressListeners = new Map<string, (received: number, total: number) => void>();
function listenProgress(scope: unknown): void {
  const target = scope as Scope;
  target.nummoAndroidUpdate ??= (id, received, total) => {
    if (typeof received === 'number' && typeof total === 'number') progressListeners.get(id)?.(received, total);
  };
}

// Downloads and verifies the APK; progress through `window.nummoAndroidUpdate(id, received, total)`, the end through
// `nummoAndroidResult(id, outcome, reason)`. Aborting cancels the download (the partial file is deleted by the app).
export function downloadUpdateOnDevice(bridge: AndroidUpdater, request: UpdateDownload, onProgress: (received: number, total: number) => void,
  signal?: AbortSignal, scope: unknown = globalThis): Promise<UpdateDownloadResult> {
  listen(scope);
  listenProgress(scope);
  if (signal?.aborted) return Promise.resolve({ outcome: 'cancelled' });
  counter += 1;
  const id = `update-${counter}`;
  return new Promise((resolve) => {
    const finish = (result: UpdateDownloadResult) => {
      progressListeners.delete(id);
      signal?.removeEventListener('abort', abort);
      resolve(result);
    };
    const abort = () => {
      if (!pending.delete(id)) return;
      try { bridge.updateCancel(id); } catch { /* already finished */ }
      finish({ outcome: 'cancelled' });
    };
    progressListeners.set(id, onProgress);
    pending.set(id, (outcome, value) => {
      if (outcome === 'ok') finish({ outcome: 'ok' });
      else if (outcome === 'cancelled') finish({ outcome: 'cancelled' });
      else finish({ outcome: 'error', reason: failures.includes(value as UpdateFailure) ? value as UpdateFailure : 'error' });
    });
    signal?.addEventListener('abort', abort);
    try { bridge.updateDownload(id, request.url, request.sha256 ?? '', request.sha256Url ?? '', request.size); }
    catch { pending.delete(id); finish({ outcome: 'error', reason: 'error' }); }
  });
}

// Android's settings page "install unknown apps" for Nummo: ok = allowed on the way back, cancelled = still not allowed.
export function allowUpdateInstallsOnDevice(bridge: AndroidUpdater, scope: unknown = globalThis): Promise<AndroidOutcome> {
  listen(scope);
  counter += 1;
  const id = `install-permission-${counter}`;
  return new Promise((resolve) => {
    pending.set(id, (outcome) => resolve(outcome));
    try { bridge.allowUpdateInstalls(id); } catch { pending.delete(id); resolve('error'); }
  });
}

// Hands the verified APK to Android's installer, which asks the user to confirm. A confirmed update replaces the app (and
// closes it): the page gets no answer then. cancelled = the user declined, unavailable = no permission or no verified file.
export function installUpdateOnDevice(bridge: AndroidUpdater, scope: unknown = globalThis): Promise<AndroidOutcome> {
  listen(scope);
  counter += 1;
  const id = `install-${counter}`;
  return new Promise((resolve) => {
    pending.set(id, (outcome) => resolve(outcome));
    try { bridge.updateInstall(id); } catch { pending.delete(id); resolve('error'); }
  });
}

// Bar colours: only a plain `#RRGGBB` reaches the app (the theme's backgrounds always are).
export function systemBarsColor(color: string): string | null {
  return /^#[0-9A-Fa-f]{6}$/.test(color) ? color : null;
}

const outcomes: readonly AndroidOutcome[] = ['ok', 'cancelled', 'unavailable', 'error'];
let counter = 0;
const pending = new Map<string, (outcome: AndroidOutcome, value: unknown) => void>();

// Answers of the app arrive through one global function, by request ID; each request is answered once.
function listen(scope: unknown): void {
  const target = scope as Scope;
  target.nummoAndroidResult ??= (id, outcome, value) => {
    const resolve = pending.get(id);
    pending.delete(id);
    resolve?.(outcomes.includes(outcome as AndroidOutcome) ? outcome as AndroidOutcome : 'error', value);
  };
}

// The device's unlock (fingerprint, face, PIN), answered by the app through `window.nummoAndroidResult(id, outcome)`.
// One answer per request; an aborted request cancels the prompt and resolves as "cancelled".
export function authenticateOnDevice(bridge: AndroidBridge, signal?: AbortSignal, scope: unknown = globalThis): Promise<AndroidOutcome> {
  listen(scope);
  if (signal?.aborted) return Promise.resolve('cancelled');
  counter += 1;
  const id = `lock-${counter}`;
  return new Promise((resolve) => {
    const finish = (outcome: AndroidOutcome) => { signal?.removeEventListener('abort', abort); resolve(outcome); };
    const abort = () => {
      if (!pending.delete(id)) return;
      try { bridge.cancelAuthentication(id); } catch { /* prompt already gone */ }
      finish('cancelled');
    };
    pending.set(id, finish);
    signal?.addEventListener('abort', abort);
    try { bridge.authenticate(id); } catch { pending.delete(id); finish('error'); }
  });
}

// Saves a file through the system's "save as" sheet. From 1.0.16 (`NummoSave/1`) the app tells how it ended: ok only once the file is
// written. An older app never answers: `unknown`, which no caller may present as saved (audit of 24 December: a cancelled backup
// was shown as downloaded, right beside "Elimina tutte").
export type SaveOutcome = AndroidOutcome | 'unknown';
export function saveFileOnDevice(bridge: AndroidBridge, name: string, mime: string, content: string, scope: unknown = globalThis): Promise<SaveOutcome> {
  if (!/(?:^| )NummoSave\/1(?: |$)/.test((scope as Scope).navigator?.userAgent ?? '')) {
    bridge.saveFile(name, mime, content);
    return Promise.resolve('unknown');
  }
  listen(scope);
  counter += 1;
  const id = `save-${counter}`;
  return new Promise((resolve, reject) => {
    pending.set(id, (outcome) => resolve(outcome));
    try { (bridge as unknown as { saveFileResult(id: string, name: string, mime: string, content: string): void }).saveFileResult(id, name, mime, content); }
    catch (error) { pending.delete(id); reject(error); }
  });
}

// Google's ID token for the account the user picks (system sheet), to sign in to Firebase with it. `unavailable`: no Google
// account on the device (or the app is not registered with the project). A token is only ever a bounded JWT-shaped string.
type GoogleSignInResult = { outcome: 'ok'; idToken: string } | { outcome: Exclude<AndroidOutcome, 'ok'> };

export function googleSignInOnDevice(bridge: AndroidGoogleSignIn, scope: unknown = globalThis): Promise<GoogleSignInResult> {
  listen(scope);
  counter += 1;
  const id = `google-${counter}`;
  return new Promise((resolve) => {
    pending.set(id, (outcome, value) => {
      if (outcome !== 'ok') { resolve({ outcome }); return; }
      const token = typeof value === 'string' && value.length <= 8192 && /^[\w-]+\.[\w-]+\.[\w-]+$/.test(value) ? value : null;
      resolve(token ? { outcome, idToken: token } : { outcome: 'error' });
    });
    try { bridge.googleSignIn(id); } catch { pending.delete(id); resolve({ outcome: 'error' }); }
  });
}

// The notification permission (Android 13+) asked by the app: ok = granted and turned on, cancelled = refused this
// time, unavailable = refused for good (only Android's settings can allow it now).
export function requestNotificationsOnDevice(bridge: AndroidNotifications, scope: unknown = globalThis): Promise<AndroidOutcome> {
  listen(scope);
  counter += 1;
  const id = `notifications-${counter}`;
  return new Promise((resolve) => {
    pending.set(id, (outcome) => resolve(outcome));
    try { bridge.requestNotifications(id); } catch { pending.delete(id); resolve('error'); }
  });
}

// Height of the status bar in CSS pixels (app 0.3.12, 27 November, on request): the app no longer pads the WebView at the top,
// so the page draws under the status bar (blurred glass top bar, as in Morphe) and pads its own bar with this value. Optional
// bridge method plus `window.nummoAndroidInsets(top)` when it changes; 0 in a browser and in an older app (nothing changes).
export function parseTopInset(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 200 ? value : 0;
}

export function androidTopInset(scope: unknown = globalThis): number {
  const bridge = androidBridge(scope) as unknown as { topInset?: unknown } | undefined;
  if (!bridge || typeof bridge.topInset !== 'function') return 0;
  try { return parseTopInset((bridge.topInset as () => unknown)()); } catch { return 0; }
}

// Navigation bar (app 0.3.15, 28 November, on request): the page draws under it as well, only the gesture handle shows.
export function androidBottomInset(scope: unknown = globalThis): number {
  const bridge = androidBridge(scope) as unknown as { bottomInset?: unknown } | undefined;
  if (!bridge || typeof bridge.bottomInset !== 'function') return 0;
  try { return parseTopInset((bridge.bottomInset as () => unknown)()); } catch { return 0; }
}

type InsetScope = { nummoAndroidInsets?: (top: unknown, bottom?: unknown, height?: unknown, navigation?: unknown, ime?: unknown) => void };
const insetListeners = new Set<() => void>();
let topInsetValue: number | undefined;
let bottomInsetValue: number | undefined;
let windowHeightValue: number | undefined;
let navigationInsetValue: number | undefined;
// Height the keyboard is heading to, in dp (app 1.0.0): sent with the insets as soon as Android announces it, before its animation.
let imeTargetValue = 0;

function windowHeight(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
}

function readWindowMetric(name: 'viewportHeight' | 'navigationInset'): unknown {
  const bridge = androidBridge() as unknown as Partial<Record<typeof name, () => unknown>> | undefined;
  try { return bridge?.[name]?.(); } catch { return undefined; }
}

export function currentAndroidWindowHeight(): number {
  return windowHeightValue ??= windowHeight(readWindowMetric('viewportHeight'));
}

export function currentNavigationInset(): number {
  return navigationInsetValue ??= parseTopInset(readWindowMetric('navigationInset'));
}

export function currentTopInset(): number {
  topInsetValue ??= androidTopInset();
  return topInsetValue;
}

export function currentBottomInset(): number {
  bottomInsetValue ??= androidBottomInset();
  return bottomInsetValue;
}

export function subscribeTopInset(listener: () => void, scope: unknown = globalThis): () => void {
  const target = scope as InsetScope;
  target.nummoAndroidInsets ??= (top, bottom, height, navigation, ime) => {
    const next = parseTopInset(top);
    const nextBottom = bottom === undefined ? bottomInsetValue ?? 0 : parseTopInset(bottom);
    const nextHeight = height === undefined ? windowHeightValue : windowHeight(height);
    const nextNavigation = navigation === undefined ? navigationInsetValue : parseTopInset(navigation);
    const nextIme = ime === undefined ? imeTargetValue : parseImeHeight(ime);
    if (next === topInsetValue && nextBottom === bottomInsetValue && nextHeight === windowHeightValue && nextNavigation === navigationInsetValue
      && nextIme === imeTargetValue) return;
    topInsetValue = next;
    bottomInsetValue = nextBottom;
    windowHeightValue = nextHeight;
    navigationInsetValue = nextNavigation;
    imeTargetValue = nextIme;
    insetListeners.forEach((notify) => notify());
  };
  insetListeners.add(listener);
  return () => { insetListeners.delete(listener); };
}

export function currentImeTarget(): number {
  return imeTargetValue;
}

function parseImeHeight(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 4000 ? value : 0;
}

// Keyboard transitions (app 1.0.0, docs/android-tastiera.md). The page opts in: the app then stops resizing the WebView at every
// frame of the keyboard's animation. It grows the WebView once when the keyboard starts closing, after telling the page, and
// shrinks it once when the keyboard has finished opening; in between the page moves what is anchored to its bottom with a CSS
// transition on the keyboard's own duration and curve. Older apps lack the method (the bridge call throws): false, and the
// keyboard keeps resizing the page frame by frame as before.
let imeTransitionsOn = false;
// Whether the app announces the keyboard's animation to this page (enableAndroidImeTransitions).
export const androidImeTransitionsOn = (): boolean => imeTransitionsOn;
export function enableAndroidImeTransitions(scope: unknown = globalThis): boolean {
  const bridge = androidBridge(scope) as unknown as { imeTransitions?: () => unknown } | undefined;
  if (!bridge || typeof bridge.imeTransitions !== 'function') return false;
  try { return imeTransitionsOn = bridge.imeTransitions() === true; } catch { return false; }
}

// Optional (after version 1.0.1): the page tells the app that the keyboard is about to close, so the WebView is whole again before
// the keyboard moves and no empty strip shows above it. An older app refuses the first call and is not asked again.
export type AndroidImeAnticipation = { eager: (allowed: boolean) => void; closing: () => void };
export function androidImeAnticipation(scope: unknown = globalThis): AndroidImeAnticipation {
  const bridge = androidBridge(scope) as unknown as { imeEager?: (allowed: boolean) => void; imeClosing?: () => void } | undefined;
  let supported = typeof bridge?.imeEager === 'function' && typeof bridge.imeClosing === 'function';
  const call = (run: () => void) => { if (supported) try { run(); } catch { supported = false; } };
  return { eager: (allowed) => call(() => bridge!.imeEager!(allowed)), closing: () => call(() => bridge!.imeClosing!()) };
}

// One keyboard animation, in dp and ms as the app sends it: where the keyboard is, where it is heading, the WebView's bottom
// padding (the part of the keyboard the WebView already leaves out) and the animation's duration and easing.
export type AndroidImeStart = { current: number; target: number; padding: number; duration: number; easing: string };
type ImeScope = { nummoAndroidIme?: (...values: unknown[]) => void; nummoAndroidImeEnd?: () => void };
const imeListeners = new Set<{ start: (move: AndroidImeStart) => void; end: () => void }>();

// `linear(…)` sampled from the animation's own interpolator; anything else from the app is refused for `linear`.
export function parseImeEasing(value: unknown): string {
  if (typeof value !== 'string' || value.length > 600) return 'linear';
  const match = /^linear\(([-0-9., ]+)\)$/.exec(value);
  if (!match) return 'linear';
  const stops = match[1]!.split(',').map((stop) => Number(stop.trim()));
  return stops.length >= 2 && stops.length <= 64 && stops.every((stop) => Number.isFinite(stop) && stop >= -1 && stop <= 2)
    ? `linear(${stops.join(', ')})` : 'linear';
}

export function parseImeStart(current: unknown, target: unknown, padding: unknown, duration: unknown, easing: unknown): AndroidImeStart | null {
  const heights = [current, target, padding].map(parseImeHeight);
  if (![current, target, padding].every((value) => typeof value === 'number' && Number.isFinite(value))) return null;
  if (typeof duration !== 'number' || !Number.isFinite(duration) || duration < 0 || duration > 2000) return null;
  return { current: heights[0]!, target: heights[1]!, padding: heights[2]!, duration, easing: parseImeEasing(easing) };
}

export function subscribeAndroidIme(start: (move: AndroidImeStart) => void, end: () => void, scope: unknown = globalThis): () => void {
  const target = scope as ImeScope;
  target.nummoAndroidIme ??= (current, heading, padding, duration, easing) => {
    const move = parseImeStart(current, heading, padding, duration, easing);
    if (move) imeListeners.forEach((listener) => listener.start(move));
  };
  target.nummoAndroidImeEnd ??= () => imeListeners.forEach((listener) => listener.end());
  const listener = { start, end };
  imeListeners.add(listener);
  return () => { imeListeners.delete(listener); };
}

// Optional too (after version 1.0.0, 23 December, on request): the theme chosen in Settings, which the app keeps for its start screen
// (white with a black logo, or dark). Older apps refuse the call and keep their dark start screen.
export function setAndroidThemeMode(mode: 'system' | 'light' | 'dark', scope: unknown = globalThis): void {
  const bridge = androidBridge(scope) as (AndroidBridge & { setThemeMode?: (mode: string) => void }) | undefined;
  try { bridge?.setThemeMode?.(mode); } catch { /* older app, or app gone */ }
}

// Optional too (after version 1.0.5): whether the app lock is on. The app then keeps no picture of itself for the recent apps, which
// Android would also show for a moment on return, before the lock screen. Older apps refuse the call.
export function setAndroidLockEnabled(enabled: boolean, scope: unknown = globalThis): void {
  const bridge = androidBridge(scope) as (AndroidBridge & { setLockEnabled?: (enabled: boolean) => void }) | undefined;
  try { bridge?.setLockEnabled?.(enabled); } catch { /* older app, or app gone */ }
}

// Optional too (version 0.3.14, 27 November, on request): the launcher icon, one activity-alias per icon (NummoBridge.appIcon /
// setAppIcon). Its presence also marks an app whose WebView honours the viewport tag, which the interface scale needs.
type AndroidAppIcons = { appIcon(): string; setAppIcon(id: string): void };
export function androidAppIcons(scope: unknown = globalThis): (AndroidBridge & AndroidAppIcons) | undefined {
  const bridge = androidBridge(scope);
  if (!bridge) return undefined;
  const record = bridge as unknown as Record<string, unknown>;
  return typeof record.appIcon === 'function' && typeof record.setAppIcon === 'function' ? bridge as AndroidBridge & AndroidAppIcons : undefined;
}

export function deviceDictation(scope: unknown = globalThis) {
  if (!/(?:^| )NummoSpeech\/1(?: |$)/.test((scope as Scope).navigator?.userAgent ?? '')) return;
  const bridge = androidBridge(scope) as { dictate?(id: string, language: string): void } | undefined;
  if (!bridge?.dictate) return;
  return (language: string, done: (status: AndroidOutcome, text: string) => void) => {
    listen(scope);
    const id = 'speech-' + crypto.randomUUID();
    pending.set(id, (status, text) => done(status, typeof text === 'string' ? text : ''));
    try { bridge.dictate!(id, language); } catch { pending.delete(id); done('unavailable', ''); }
    return () => { pending.delete(id); };
  };
}

// Whether the page can ask for the microphone itself (getUserMedia). Always in a browser; in the app from NummoAudio/1, before which
// it is refused without a question.
export function pageMicrophone(scope: unknown = globalThis): boolean {
  return !androidBridge(scope) || /(?:^| )NummoAudio\/1(?: |$)/.test((scope as Scope).navigator?.userAgent ?? '');
}

// Dictation drawn by the page (NummoSpeech/2, from 1.0.19): the words so far and the volume of the voice (0-1) through
// `window.nummoAndroidSpeech`, the end through `nummoAndroidResult`. `stop` keeps what was heard, `cancel` gives no answer.
export type Listening = { text: (words: string) => void; level: (value: number) => void; done: (status: AndroidOutcome, value: string) => void };
const listenings = new Map<string, Listening>();
export function deviceListening(scope: unknown = globalThis): ((language: string, to: Listening) => { stop: () => void; cancel: () => void }) | undefined {
  if (!/(?:^| )NummoSpeech\/2(?: |$)/.test((scope as Scope).navigator?.userAgent ?? '')) return undefined;
  const bridge = androidBridge(scope) as { startDictation?(id: string, language: string): void; endDictation?(id: string, keep: boolean): void } | undefined;
  if (!bridge?.startDictation || !bridge.endDictation) return undefined;
  return (language, to) => {
    listen(scope);
    (scope as Scope).nummoAndroidSpeech ??= (id, kind, value) => {
      const current = listenings.get(id);
      if (kind === 'text' && typeof value === 'string') current?.text(value);
      else if (kind === 'level' && typeof value === 'number' && value >= 0 && value <= 1) current?.level(value);
    };
    const id = 'speech-' + crypto.randomUUID();
    const forget = () => { pending.delete(id); listenings.delete(id); };
    listenings.set(id, to);
    pending.set(id, (status, value) => { forget(); to.done(status, typeof value === 'string' ? value : ''); });
    const end = (keep: boolean) => { try { bridge.endDictation!(id, keep); } catch { /* app gone */ } };
    try { bridge.startDictation!(id, language); } catch { forget(); to.done('unavailable', ''); }
    return { stop: () => { if (pending.has(id)) end(true); }, cancel: () => { if (pending.has(id)) { forget(); end(false); } } };
  };
}
