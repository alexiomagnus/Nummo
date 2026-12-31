// Signing in to the project of a host from the app on the Home Screen of an iPhone or iPad. There the Google window opens without a
// handle the SDK can watch, and may never give its outcome back: the page itself goes to Google and returns. The return works only
// when the sign-in pages are on the address of the app, because the system keeps the storage of other sites apart: so only for the
// project that serves this site, whose OAuth client must allow `https://<site>/__/auth/handler` (docs/firebase-personale.md).
// No Firebase here: the workspace reads it at startup.
import { isAppleMobile, isStandalone } from './pushNotifications.ts';

type Page = { window?: Window & typeof globalThis; navigator?: Navigator };
const current = (): Page => ({ window: globalThis.window, navigator: globalThis.navigator });
export const onAppleHomeScreen = ({ window: win, navigator: nav }: Page = current()) => isAppleMobile(nav) && isStandalone(win, nav);
// A tab of the browser on an iPhone or iPad, where a link always lands even with Nummo on the Home Screen.
export const inAppleBrowser = ({ window: win, navigator: nav }: Page = current()) => isAppleMobile(nav) && !isStandalone(win, nav);
// The address to sign in from with a redirect; null: with the window, as everywhere else.
export function redirectDomain(projectId: string, page: Page = current()): string | null {
  const host = page.window?.location?.hostname;
  return host && onAppleHomeScreen(page) && [`${projectId}.web.app`, `${projectId}.firebaseapp.com`].includes(host) ? host : null;
}

// What was being asked when the page left for Google. In this tab only, and used once.
export type PendingJoin = { url: string; name: string; from?: string };
const key = 'nummo.roomJoin.v1';
export function pendingJoin(): PendingJoin | null {
  try {
    const { url, name, from } = JSON.parse(sessionStorage.getItem(key) ?? 'null') ?? {};
    return typeof url === 'string' && typeof name === 'string' && (from === undefined || typeof from === 'string') ? { url, name, from } : null;
  } catch { return null; }
}
export const keepJoin = (join: PendingJoin) => sessionStorage.setItem(key, JSON.stringify(join));
export function forgetJoin() { try { sessionStorage.removeItem(key); } catch { /* nothing kept */ } }

// Rejects with `code` when `work` takes longer than `ms`.
export function within<T>(work: Promise<T>, ms: number, code: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([work, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(Object.assign(new Error(code), { code })), ms); })])
    .finally(() => clearTimeout(timer));
}
