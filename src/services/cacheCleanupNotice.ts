// Keep the result of logout across the reload required by Firestore termination.
export const cacheCleanupMessage = 'Sei uscito, ma la copia offline di Firestore è ancora su questo dispositivo. Chiudi le altre schede di Nummo, poi accedi ed esci di nuovo per rimuoverla.';

const key = 'nummo.firestore.cacheCleanup.v1';

export function writeCacheCleanupNotice(pending: boolean, storage?: Pick<Storage, 'setItem' | 'removeItem'>): void {
  try {
    const target = storage ?? globalThis.sessionStorage;
    if (pending) target.setItem(key, '1');
    else target.removeItem(key);
  } catch { /* storage unavailable */ }
}

export function readCacheCleanupNotice(storage?: Pick<Storage, 'getItem'>): boolean {
  try { return (storage ?? globalThis.sessionStorage).getItem(key) === '1'; }
  catch { return false; }
}
