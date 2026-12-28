import { readLines, type PersonalLine } from '../domain/roomLedger.ts';

// Cache only the individual ledger. Serialize updates in IndexedDB so a new
// snapshot cannot undo a fund confirmation made in another tab.
let opening: Promise<IDBDatabase> | undefined;
export async function ledger(scope: string, resetAt: number, key?: string, change?: (old: PersonalLine[]) => PersonalLine[], previous?: { project: string; room: string; person: string }) {
  const db = await (opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('nummo.roomLedger.v1', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('lines');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
  return new Promise<Record<string, PersonalLine[]>>((resolve, reject) => {
    const tx = db.transaction('lines', change || resetAt ? 'readwrite' : 'readonly');
    const store = tx.objectStore('lines');
    const req = store.get(scope);
    let result: Record<string, PersonalLine[]>;
    req.onsuccess = () => {
      try {
        result = Object.fromEntries(Object.entries(req.result ?? {}).map(([k, v]) => [k, readLines(v).filter(line => Date.parse(line.entry.created_at) > resetAt)]));
        if (key && change) {
          if (previous && !result[key]) {
            // Moving a projection keeps the personal IDs and confirmed choices.
            const prior = Object.keys(result).find(k => {
              const [project, room, , person] = JSON.parse(k);
              return project === previous.project && room === previous.room && person === previous.person;
            });
            if (prior) {
              result[key] = result[prior]!.map(l => ({ ...l, entry: { ...l.entry, group_id: JSON.parse(key)[1] } }));
              delete result[prior];
            }
          }
          result[key] = change(result[key] ?? []);
        }
        if (change || resetAt) store.put(result, scope);
      } catch { tx.abort(); }
    };
    tx.onabort = () => reject(Error());
    tx.oncomplete = () => resolve(result);
  });
}
