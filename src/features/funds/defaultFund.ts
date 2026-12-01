// Read the legacy browser preference for migration to the archive. Keep the existing storage key.
export const defaultFundKey = (uid: string) => `nummo.defaultFund.v1.${uid}`;


export function readDefaultFund(uid: string): string {
  try {
    const value = localStorage.getItem(defaultFundKey(uid));
    return value && /^[0-9a-f-]{36}$/.test(value) ? value : '';
  } catch { return ''; }
}
