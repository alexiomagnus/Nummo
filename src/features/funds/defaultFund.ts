// The preferred fund (one, for Nuova spesa and new lists; the separate list key of earlier versions is no longer read) is remembered per archive in this browser.
// A fund that no longer exists or is archived is simply ignored.
export const defaultFundKey = (uid: string) => `nummo.defaultFund.v1.${uid}`;


export function readDefaultFund(uid: string): string {
  try {
    const value = localStorage.getItem(defaultFundKey(uid));
    return value && /^[0-9a-f-]{36}$/.test(value) ? value : '';
  } catch { return ''; }
}

export function writeDefaultFund(uid: string, id: string): void {
  try {
    const key = defaultFundKey(uid);
    if (id) localStorage.setItem(key, id);
    else localStorage.removeItem(key);
  } catch { /* storage denied: the choice lasts for the session */ }
}
