// Preferred funds are remembered per archive in this browser.
// A fund that no longer exists or is archived is simply ignored.
export const defaultFundKey = (uid: string) => `nummo.defaultFund.v1.${uid}`;

type FundPreference = 'expense' | 'list';
const preferenceKey = (uid: string, target: FundPreference) => target === 'expense' ? defaultFundKey(uid) : `nummo.defaultListFund.v1.${uid}`;

export function readDefaultFund(uid: string, target: FundPreference = 'expense'): string {
  try {
    const value = localStorage.getItem(preferenceKey(uid, target));
    return value && /^[0-9a-f-]{36}$/.test(value) ? value : '';
  } catch { return ''; }
}

export function writeDefaultFund(uid: string, id: string, target: FundPreference = 'expense'): void {
  try {
    const key = preferenceKey(uid, target);
    if (id) localStorage.setItem(key, id);
    else localStorage.removeItem(key);
  } catch { /* storage denied: the choice lasts for the session */ }
}
