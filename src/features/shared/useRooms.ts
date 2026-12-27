import { useEffect, useMemo, useState } from 'react';
import type { Firestore, DocumentData } from 'firebase/firestore';
import type { Currency } from '../../domain/currency';
import { personalArchive, personalLines, type PersonalLine } from '../../domain/roomLedger';
import { entryFitsGroup, parseSyncedSharedEntry, parseSyncedSharedGroup, sharedCash, sharedSpending, type SyncedSharedEntry, type SyncedSharedGroup } from '../../domain/sharedExpense';
import { activeFirebaseConfig, backendMode } from '../../services/backendConfig';
import { invitation } from '../../services/roomInvitation';
import { localRoomResetKey } from '../../services/deviceReset';
import { ledger } from '../../services/roomCache';

const emptyLines: Record<string, PersonalLine[]> = {};
const emptyLinks: Link[] = [];
type Link = { url: string; uid: string };
export type Room = { db: Firestore; uid: string; host: boolean; cacheKey: string; group: SyncedSharedGroup; entries: SyncedSharedEntry[]; authors: Map<string,string> };
const failure = 'Gruppo non disponibile. Controlla la connessione, gli accessi e le regole Firebase.';
const cacheError = 'Non riesco ad aggiornare lo storico personale su questo dispositivo.';
export function useRooms(uid: string, local: boolean, currency: Currency) {
  const identity = JSON.stringify([backendMode, local ? null : activeFirebaseConfig?.projectId, uid]);
  const scope = identity + currency;
  const storage = 'nummo.rooms.v1.' + scope;
  const resetKey = 'nummo.roomReset.v1.' + identity;
  const [resetAt, setResetAt] = useState<number | null>(() => {
    if (!local) return backendMode === 'hybrid' ? 0 : null;
    try {
      const at = Number(localStorage.getItem(localRoomResetKey));
      return Number.isSafeInteger(at) && at >= 0 ? at : null;
    } catch { return null; }
  });
  const [resetError, setResetError] = useState(local && resetAt === null);
  const [saved, setSaved] = useState<{ storage: string; links: Link[] }>();
  const links = saved?.storage === storage ? saved.links : emptyLinks;
  const [rooms, setRooms] = useState<Record<string, Room>>({});
  const [messages, setMessages] = useState<Record<string, string>>({});
  const [cache, setCache] = useState<{ scope: string; lines: Record<string, PersonalLine[]> }>();
  const generation = scope + '/' + resetAt;
  const lines = cache?.scope === generation ? cache.lines : emptyLines;
  const setLines = (value: Record<string, PersonalLine[]>) => setCache({ scope: generation, lines: value });
  const [storageError, setStorageError] = useState(false);
  const [retry, refresh] = useState(0);
  const host = !local && backendMode !== 'hybrid';
  useEffect(() => {
    if (!host) return;
    let active = true;
    let stop: (() => void) | undefined;
    const failed = () => { if (active) setResetError(true); };
    void Promise.all([import('firebase/firestore'), import('../../services/firebase')]).then(([sdk, service]) => {
      if (!active) return;
      stop = sdk.onSnapshot(sdk.doc(service.getDatabase(), 'users', uid, 'settings', 'roomReset'),
        { includeMetadataChanges: true }, snap => {
          if (!active || snap.metadata.hasPendingWrites) return;
          if (snap.metadata.fromCache) {
            if (!navigator.onLine) {
              const last = Number(localStorage.getItem(resetKey));
              if (Number.isFinite(last) && last >= 0) setResetAt(last);
            }
            return;
          }
          const stamp = snap.data()?.at;
          if (snap.exists() && !(stamp instanceof sdk.Timestamp)) return failed();
          const at = stamp ? stamp.toMillis() : 0;
          setResetError(false);
          setResetAt(at);
          try { localStorage.setItem(resetKey, String(at)); } catch { failed(); }
        }, failed);
    }).catch(failed);
    return () => { active = false; stop?.(); };
  }, [host, uid, resetKey, retry]);

  const saveLink = async (url: string) => {
    const input = invitation(url);
    if (storageError || !input || input.currency !== currency) throw Error();
    if (host && activeFirebaseConfig?.projectId === input.config.projectId) throw Error();
    const previous = links.find(l => invitation(l.url)?.room === input.room);
    if (previous && invitation(previous.url)?.config.projectId !== input.config.projectId) throw Error();
    const { join } = await import('../../services/rooms');
    const account = await join(input, identity);
    const next = [...links.filter(l => invitation(l.url)?.room !== input.room), { url, uid: account }];
    localStorage.setItem(storage, JSON.stringify(next));
    setSaved({ storage, links: next });
  };
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storage) ?? '[]');
      if (!Array.isArray(saved) || saved.some(l => !invitation(l.url) || typeof l.uid !== 'string')) throw Error();
      setStorageError(false);
      setSaved({ storage, links: saved });
    } catch { setSaved({ storage, links: [] }); setStorageError(true); }
  }, [storage]);

  useEffect(() => {
    let active = true;
    if (resetAt === null) return;
    const cutoff = resetAt;
    const stops: (() => void)[] = [];
    setRooms({}); setMessages({}); setLines({});
    const status = (key: string, text: string) => {
      if (!active) return;
      setMessages(old => ({ ...old, [key]: text }));
      if (text) setRooms(old => { const next = { ...old }; delete next[key]; return next; });
    };
    if (host || links.length) void ledger(scope, cutoff).then(v => { if (active) setLines(v); }).catch(() => status('cache', cacheError));
    async function subscribe() {
      if (!host && !links.length) return;
      const [{ onAuthStateChanged }, { collection, doc, onSnapshot }, { guest }, { getDatabase }] = await Promise.all([
        import('firebase/auth'), import('firebase/firestore'), import('../../services/rooms'), import('../../services/firebase'),
      ]);
      if (!active) return;
      const listen = (db: Firestore, account: string, id: string, data: DocumentData, person?: string) => {
        if (data.currency !== currency) { status(id, 'La valuta del gruppo è diversa da quella del tuo archivio.'); return; }
        const time = data.created_at?.toDate?.().toISOString();
        const group = parseSyncedSharedGroup({ ...data, id, created_at: time, updated_at: time, revision: 1 });
        if (!group || (person && !group.people.some(p => p.id === person))) throw Error();
        const mine = person ? parseSyncedSharedGroup({ ...group, self_id: person,
          people: [{ id: group.self_id, name: data.hostName }, ...group.people.filter(p => p.id !== person)] }) : group;
        if (!mine) throw Error();
        return onSnapshot(collection(db, 'rooms', id, 'entries'), { includeMetadataChanges: true }, snapshot => {
          if (!active || snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
          try {
            const authors = new Map<string,string>();
            const entries = snapshot.docs.map(row => {
              const d = row.data();
              const e = parseSyncedSharedEntry({ ...d, id: row.id, group_id: id, fund_id: null, category_id: null,
                created_at: d.created_at.toDate().toISOString(), updated_at: d.updated_at.toDate().toISOString() });
              if (!e || !entryFitsGroup(e, mine)) throw Error();
              authors.set(e.id, d.author);
              return e;
            });
            const cacheKey = JSON.stringify([db.app.options.projectId, id, account, mine.self_id]);
            status(id, '');
            setRooms(old => ({ ...old, [id]: { db, cacheKey, uid: account, host: !person, group: mine, entries, authors } }));
            void ledger(scope, cutoff, cacheKey, old => personalLines(mine, entries, old, cutoff)).then(v => { if (active) setLines(v); })
              .catch(() => status('cache', cacheError));
          } catch { status(id, failure); }
        }, () => status(id, failure));
      };
      if (host) {
        const db = getDatabase();
        const seen = new Map<string, () => void>();
        stops.push(onSnapshot(collection(db, 'rooms'), { includeMetadataChanges: true }, snap => {
          if (snap.metadata.fromCache || snap.metadata.hasPendingWrites) return;
          for (const row of snap.docs) {
            if (row.data().closed) {
              seen.get(row.id)?.();
              seen.delete(row.id);
              setRooms(old => { const next = { ...old }; delete next[row.id]; return next; });
              continue;
            }
            if (seen.has(row.id) || row.data().currency !== currency) continue;
            try {
              const stop = listen(db, uid, row.id, row.data());
              if (stop) { seen.set(row.id, stop); stops.push(stop); }
            }
            catch { status(row.id, failure); }
          }
        }, () => status('host', failure)));
      }
      for (const link of links) {
        const { room: id, person, config } = invitation(link.url)!;
        const { auth, db } = guest(config, identity);
        const ref = doc(db, 'rooms', id);
        let membership: (() => void) | undefined, group: (() => void) | undefined, entries: (() => void) | undefined;
        const clear = () => { entries?.(); group?.(); };
        const denied = () => { clear(); status(id, 'Accesso in attesa di approvazione o revocato.'); };
        stops.push(onAuthStateChanged(auth, user => {
          membership?.(); clear();
          if (user?.uid !== link.uid) { status(id, 'Accedi di nuovo con Google per vedere il gruppo.'); return; }
          membership = onSnapshot(doc(ref, 'members', link.uid), { includeMetadataChanges: true }, snap => {
            if (snap.metadata.fromCache || snap.metadata.hasPendingWrites) return;
            clear();
            if (snap.data()?.person !== person) return denied();
            group = onSnapshot(ref, { includeMetadataChanges: true }, row => {
              if (row.metadata.fromCache || row.metadata.hasPendingWrites) return;
              entries?.();
              try { entries = listen(db, link.uid, id, row.data()!, person); } catch { status(id, failure); }
            }, denied);
          }, denied);
        }), () => { membership?.(); clear(); });
      }
    }
    void subscribe().catch(() => status('host', failure));
    return () => { active = false; stops.forEach(stop => stop()); };
  }, [links, host, uid, identity, scope, currency, retry, resetAt]);

  const archive = useMemo(() => personalArchive(Object.values(lines).flat()), [lines]);
  const spending = useMemo(() => sharedSpending(archive, currency), [archive, currency]);
  const cash = useMemo(() => sharedCash(archive), [archive]);
  async function assign(room: string, entry: SyncedSharedEntry, fund_id: string | null, category_id: string | null) {
    if (resetAt === null) throw Error();
    setLines(await ledger(scope, resetAt, rooms[room]!.cacheKey, old => {
      if (!old.some(l => l.source === entry.id && l.entry.revision === entry.revision)) throw Error();
      return old.map(l => l.source !== entry.id ? l : { ...l, entry: { ...l.entry, fund_id, category_id } });
    }));
  }
  return { rooms, links, messages: resetError ? { ...messages, reset: failure } : storageError ? { ...messages, storage: cacheError } : messages, lines, spending, cash, host, saveLink, assign, retry: () => refresh(v => v + 1) };
}
export type Rooms = ReturnType<typeof useRooms>;
