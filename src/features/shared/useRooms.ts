import { useEffect, useMemo, useRef, useState } from 'react';
import type { Firestore, DocumentData } from 'firebase/firestore';
import type { Currency } from '../../domain/currency';
import { personalArchive, personalLines, withChosenFunds, type ChosenFund, type PersonalLine } from '../../domain/roomLedger';
import { currentNames, parseMemberProfile, type MemberProfile } from '../../domain/memberProfile';
import { entryFitsGroup, ownShare, parseSyncedSharedEntry, parseSyncedSharedGroup, sharedCash, sharedMerchants, sharedSpending, type SharedEntryData, type SharedPerson, type SyncedSharedEntry, type SyncedSharedGroup } from '../../domain/sharedExpense';
import { activeFirebaseConfig, backendMode } from '../../services/backendConfig';
import type { Transfer } from '../../services/roomTransfer';
import { invitation, recoveryLink } from '../../services/roomInvitation';
import { localRoomResetKey } from '../../services/deviceReset';
import { forgetJoin, keepJoin, redirectDomain, within } from '../../services/roomSignIn';
import { ledger } from '../../services/roomCache';

const emptyLines: Record<string, PersonalLine[]> = {};
const emptyLinks: Link[] = [];
type Link = { url: string; uid: string };
// `roster`: everybody with the name given at the entrance, in that order.
type LoadedRoom = { roster: readonly SharedPerson[]; transfer?: Transfer; suggestions: Map<string,string>; db: Firestore; uid: string; host: boolean; cacheKey: string; group: SyncedSharedGroup; entries: SyncedSharedEntry[]; authors: Map<string,string> };
export type AccessRequest = { uid: string; email: string; name: string };
const noRequests: readonly AccessRequest[] = [];
// With the current names. `profiles` undefined: not received yet, or refused by older Rules.
// `requests`: who asks to join, only for the host. Null: the listener failed.
export type Room = LoadedRoom & { requests: readonly AccessRequest[] | null; profiles?: ReadonlyMap<string, MemberProfile>; pictures: ReadonlyMap<string, string> };
// A copy under way, or already moved to another project: nothing is written here.
export const roomLocked = (room: Pick<LoadedRoom, 'transfer'>) => room.transfer?.phase === 'copying' || room.transfer?.phase === 'moved';
// `unassigned`: the group has the entry, but the personal fund or category was not recorded.
// `refused`: the Rules of the host's project said no to an entry with a merchant, which older ones do not know.
export type RoomSave = 'saved' | 'unassigned' | 'refused' | 'failed';
export const roomMerchantRefused = 'Il gruppo ha rifiutato la spesa. Prova senza esercente: chi ospita potrebbe dover aggiornare le regole Firebase.';
export const roomSaveFailed = 'Operazione non riuscita. Verifica accesso, connessione e dati aggiornati.';
const failure = 'Gruppo non disponibile. Controlla la connessione, gli accessi e le regole Firebase.';
// How long a saved entry may take to come back from the server.
const echoWait = 10_000;
const cacheError = 'Non riesco ad aggiornare lo storico personale su questo dispositivo.';
export function useRooms(uid: string, local: boolean, currency: Currency) {
  const identity = JSON.stringify([backendMode, local ? null : activeFirebaseConfig?.projectId, uid]);
  const scope = identity + currency;
  const storage = 'nummo.rooms.v1.' + scope;
  const resetKey = 'nummo.roomReset.v1.' + identity;
  const [resetAt, setResetAt] = useState<number | null>(() => {
    if (!local) return null;
    try {
      const at = Number(localStorage.getItem(localRoomResetKey));
      return Number.isSafeInteger(at) && at >= 0 ? at : null;
    } catch { return null; }
  });
  const [resetError, setResetError] = useState(local && resetAt === null);
  const [saved, setSaved] = useState<{ storage: string; links: Link[] }>();
  const links = saved?.storage === storage ? saved.links : emptyLinks;
  const [originals, setOriginals] = useState<Record<string,string>>({});
  const [redirects, setRedirects] = useState<Record<string,string>>({});
  const [rooms, setRooms] = useState<Record<string, LoadedRoom>>({});
  const [profiles, setProfiles] = useState<Record<string, ReadonlyMap<string, MemberProfile>>>({});
  const [requests, setRequests] = useState<Record<string, readonly AccessRequest[] | null>>({});
  const [messages, setMessages] = useState<Record<string, string>>({});
  const [cache, setCache] = useState<{ scope: string; lines: Record<string, PersonalLine[]> }>();
  const generation = scope + '/' + resetAt;
  const lines = cache?.scope === generation ? cache.lines : emptyLines;
  const setLines = (value: Record<string, PersonalLine[]>) => setCache({ scope: generation, lines: value });
  const [storageError, setStorageError] = useState(false);
  const [retry, refresh] = useState(0);
  const host = !local;
  // Funds chosen while saving an entry. The line they belong to exists only once the snapshot of that revision is in the ledger.
  const chosen = useRef(new Map<string, ChosenFund & { done: (applied: boolean) => void }>());
  const settleFunds = (saved: readonly PersonalLine[] | undefined) => saved?.forEach(({ source, entry }) => {
    const choice = chosen.current.get(source);
    if (!choice || entry.revision < choice.revision) return;
    chosen.current.delete(source);
    choice.done(entry.revision === choice.revision);
  });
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

  // `name`: for a new request; an account already in the group keeps the name it has there.
  const saveLink = async (url: string, name: string, from?: string, how: 'ask' | 'silent' | 'returned' = 'ask') => {
    const input = invitation(url);
    if (storageError || !input || input.currency !== currency) throw Error();
    if (host && activeFirebaseConfig?.projectId === input.config.projectId) throw Error();
    const previous = links.find(l => invitation(l.url)?.room === input.room);
    if (previous && invitation(previous.url)?.config.projectId !== input.config.projectId) throw Error();
    const { join } = await import('../../services/rooms');
    // The page may leave for Google: RoomPanel goes on from here when it is back.
    const leaving = how === 'ask' && redirectDomain(input.config.projectId) !== null;
    if (leaving) keepJoin({ url, name, from });
    let account: string;
    try { account = await join(input, identity, host, name, how); } finally { if (leaving) forgetJoin(); }
    const current: Link[] = JSON.parse(localStorage.getItem(storage) ?? '[]');
    const next = [...current.filter(l => {
      const room = invitation(l.url)?.room;
      return room !== input.room && (!from || room !== from);
    }), { url, uid: account }];
    localStorage.setItem(storage, JSON.stringify(next));
    setSaved({ storage, links: next });
  };
  useEffect(() => {
    const read = () => {
      try {
        const saved = JSON.parse(localStorage.getItem(storage) ?? '[]');
        if (!Array.isArray(saved) || saved.some(l => !invitation(l.url) || typeof l.uid !== 'string')) throw Error();
        setStorageError(false);
        setSaved({ storage, links: saved });
      } catch { setSaved({ storage, links: [] }); setStorageError(true); }
    };
    read();
    const update = (event: StorageEvent) => { if (event.key === storage) read(); };
    window.addEventListener('storage', update);
    return () => window.removeEventListener('storage', update);
  }, [storage]);

  useEffect(() => {
    let active = true;
    if (resetAt === null) return;
    const cutoff = resetAt;
    const stops: (() => void)[] = [];
    setRooms({}); setMessages({}); setLines({}); setRedirects({}); setOriginals({}); setProfiles({}); setRequests({});
    const status = (key: string, text: string) => {
      if (!active) return;
      setMessages(old => ({ ...old, [key]: text }));
      if (text) setRooms(old => { const next = { ...old }; delete next[key]; return next; });
    };
    if (host || links.length) void ledger(scope, cutoff).then(v => { if (active) setLines(v); }).catch(() => status('cache', cacheError));
    async function subscribe() {
      if (!host && !links.length) return;
      const [{ onAuthStateChanged }, { collection, doc, limit, onSnapshot, query }, { guest }, { getDatabase }] = await Promise.all([
        import('firebase/auth'), import('firebase/firestore'), import('../../services/rooms'), import('../../services/firebase'),
      ]);
      if (!active) return;
      const redirect = (id: string, data: DocumentData, person: string) => {
        const { destination, attempt } = data.transfer;
        if (links.some(link => invitation(link.url)?.room === attempt)) return;
        const url = recoveryLink(attempt, person, currency, destination);
        const input = invitation(url);
        if (!input || (host && input.config.projectId === activeFirebaseConfig?.projectId)) return;
        void saveLink(url, '', id, 'silent').catch(() => {
          if (active) setRedirects(old => ({ ...old, [id]: url }));
        });
      };
      const listen = (db: Firestore, account: string, id: string, data: DocumentData, person?: string, inherited = false) => {
        if (data.stage) return;
        if (!person && data.transfer?.confirmed) {
          setOriginals(old => {
            const next = { ...old };
            if (data.purged) delete next[id]; else next[id] = data.name;
            return next;
          });
        }
        if (data.transfer?.phase === 'moved') {
          if (account === data.transfer.target && data.transfer.confirmed) {
            setRooms(old => { const next = { ...old }; delete next[id]; return next; });
            // The new host is already subscribed through the personal project.
            try {
              const current: Link[] = JSON.parse(localStorage.getItem(storage) ?? '[]');
              const remaining = current.filter(l => invitation(l.url)?.room !== id);
              if (remaining.length !== current.length) {
                localStorage.setItem(storage, JSON.stringify(remaining));
                setSaved({ storage, links: remaining });
              }
            } catch { status('cache', cacheError); }
            return;
          }
          if (account !== data.transfer.target) {
            setRooms(old => { const next = { ...old }; delete next[id]; return next; });
            redirect(id, data, person ?? data.self_id);
            return;
          }
        }
        if (data.currency !== currency) { status(id, 'La valuta del gruppo è diversa da quella del tuo archivio.'); return; }
        const time = data.created_at?.toDate?.().toISOString();
        const group = parseSyncedSharedGroup({ ...data, id, created_at: time, updated_at: time, revision: 1 }, true);
        if (!group || (person && !group.people.some(p => p.id === person))) throw Error();
        const mine = person ? parseSyncedSharedGroup({ ...group, self_id: person,
          people: [{ id: group.self_id, name: data.hostName }, ...group.people.filter(p => p.id !== person)] }) : group;
        if (!mine) throw Error();
        const first: readonly string[] = Array.isArray(data.ids) ? data.ids : [];
        const roster = [{ id: group.self_id, name: String(data.hostName) }, ...group.people].sort((a, b) => first.indexOf(a.id) - first.indexOf(b.id));
        const stopProfiles = onSnapshot(collection(db, 'rooms', id, 'profiles'), { includeMetadataChanges: true }, snapshot => {
          if (!active || snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
          setProfiles(old => ({ ...old, [id]: new Map(snapshot.docs.map(row => [row.id, parseMemberProfile(row.data())])) }));
        }, () => undefined);
        // A hundred at a time, whatever arrives: declining them brings the next ones.
        const stopRequests = person ? undefined : onSnapshot(query(collection(db, 'rooms', id, 'requests'), limit(100)), { includeMetadataChanges: true }, snapshot => {
          if (!active || snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
          setRequests(old => ({ ...old, [id]: snapshot.docs.map(row => ({ uid: row.id, email: String(row.data().email), name: String(row.data().name ?? '') })) }));
        }, () => { if (active) setRequests(old => ({ ...old, [id]: null })); });
        const stopEntries = onSnapshot(collection(db, 'rooms', id, 'entries'), { includeMetadataChanges: true }, snapshot => {
          if (!active || snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
          try {
            const suggestions = new Map<string,string>();
            const authors = new Map<string,string>();
            const entries = snapshot.docs.map(row => {
              const d = row.data();
              const e = parseSyncedSharedEntry({ ...d, id: row.id, group_id: id, fund_id: null, category_id: null,
                created_at: d.created_at.toDate().toISOString(), updated_at: d.updated_at.toDate().toISOString() });
              if (!e || !entryFitsGroup(e, mine)) throw Error();
              if (typeof d.suggestion === 'string') suggestions.set(e.id, d.suggestion);
              authors.set(e.id, inherited && d.author === 'person:' + mine.self_id ? account : d.author);
              return e;
            });
            const cacheKey = JSON.stringify([db.app.options.projectId, id, account, mine.self_id]);
            status(id, '');
            setRooms(old => ({ ...old, [id]: { roster, db, transfer: data.transfer, suggestions, cacheKey, uid: account, host: !person, group: mine, entries, authors } }));
            if (data.transfer?.phase === 'moved') return;
            const prior = data.previous && { project: data.previous.project, room: data.previous.room, person: mine.self_id };
            void ledger(scope, cutoff, cacheKey, old => withChosenFunds(personalLines(mine, entries, old, cutoff), chosen.current), prior).then(v => { settleFunds(v[cacheKey]); if (active) setLines(v); })
              .catch(() => status('cache', cacheError));
          } catch { status(id, failure); }
        }, () => status(id, failure));
        return () => { stopProfiles(); stopRequests?.(); stopEntries(); };
      };
      if (host) {
        const db = getDatabase();
        const seen = new Map<string, { stamp: string; stop?: () => void }>();
        stops.push(() => seen.forEach(record => record.stop?.()));
        stops.push(onSnapshot(collection(db, 'rooms'), { includeMetadataChanges: true }, snap => {
          if (snap.metadata.fromCache || snap.metadata.hasPendingWrites) return;
          for (const row of snap.docs) {
            const stamp = JSON.stringify(row.data());
            if (seen.get(row.id)?.stamp === stamp) continue;
            seen.get(row.id)?.stop?.();
            seen.set(row.id, { stamp });
            if (row.data().closed) {
              setRooms(old => { const next = { ...old }; delete next[row.id]; return next; });
              continue;
            }
            if (row.data().currency !== currency) continue;
            try {
              const stop = listen(db, uid, row.id, row.data());
              seen.set(row.id, { stamp, stop });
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
            // A common invitation does not say who: the host gave the person with the approval.
            const seat: unknown = snap.data()?.person;
            if (typeof seat !== 'string' || (person && seat !== person)) return denied();
            const inherited = snap.data()?.inherited === true;
            if (!snap.data()?.google) {
              void import('../../services/rooms').then(s => s.accessRoom(db, user, { room: id, recover: false }, host, ''))
                .catch(() => status(id, failure));
            }
            group = onSnapshot(ref, { includeMetadataChanges: true }, row => {
              if (row.metadata.fromCache || row.metadata.hasPendingWrites) return;
              entries?.();
              try { entries = listen(db, link.uid, id, row.data()!, seat, inherited); } catch { status(id, failure); }
            }, denied);
          }, denied);
        }), () => { membership?.(); clear(); });
      }
    }
    void subscribe().catch(() => status('host', failure));
    return () => { active = false; stops.forEach(stop => stop()); };
  }, [links, host, uid, identity, scope, currency, retry, resetAt]);

  const shown = useMemo(() => Object.fromEntries(Object.entries(rooms).map(([id, room]): [string, Room] => {
    const known = profiles[id];
    const names = currentNames(room.roster, known ?? new Map());
    return [id, { ...room, requests: requests[id] === undefined ? noRequests : requests[id], profiles: known, pictures: new Map([...known ?? []].map(([person, { picture }]) => [person, picture])),
      group: { ...room.group, people: room.group.people.map(p => ({ ...p, name: names.get(p.id) ?? p.name })) } }];
  })), [rooms, profiles, requests]);
  const requestCount = Object.values(shown).reduce((sum, room) => sum + (room.requests?.length ?? 0), 0);
  const archive = useMemo(() => personalArchive(Object.values(lines).flat()), [lines]);
  const spending = useMemo(() => sharedSpending(archive, currency), [archive, currency]);
  const merchants = useMemo(() => sharedMerchants(archive), [archive]);
  const cash = useMemo(() => sharedCash(archive), [archive]);
  const funded = useMemo(() => archive.entries.filter(entry => entry.fund_id !== null), [archive]);
  // Another fund for entries of any group, here only: the ones of a deleted fund.
  async function moveToFund(entries: readonly SyncedSharedEntry[], fund_id: string) {
    if (resetAt === null) throw Error();
    const seen = new Map(entries.map(entry => [entry.id, entry.fund_id]));
    for (const key of Object.keys(lines).filter(k => lines[k]!.some(l => seen.has(l.entry.id))))
      setLines(await ledger(scope, resetAt, key, old => old.map(l => seen.has(l.entry.id) && seen.get(l.entry.id) === l.entry.fund_id ? { ...l, entry: { ...l.entry, fund_id } } : l)));
  }
  async function assign(room: string, entry: SyncedSharedEntry, fund_id: string | null, category_id: string | null) {
    if (resetAt === null) throw Error();
    chosen.current.delete(entry.id);
    setLines(await ledger(scope, resetAt, rooms[room]!.cacheKey, old => {
      if (!old.some(l => l.source === entry.id && l.entry.revision === entry.revision)) throw Error();
      return old.map(l => l.source !== entry.id ? l : { ...l, entry: { ...l.entry, fund_id, category_id } });
    }));
  }
  // The fund, and the category of Nuova spesa, of an entry just saved with that revision. False: not recorded, to confirm by opening the entry.
  async function chooseFund(room: string, source: string, revision: number, fund_id: string | null, category_id?: string): Promise<boolean> {
    const key = rooms[room]?.cacheKey;
    if (resetAt === null || !key) return false;
    let done!: (applied: boolean) => void;
    const applied = new Promise<boolean>(resolve => { done = resolve; });
    chosen.current.set(source, { revision, fund_id, category_id, done });
    try {
      // The snapshot may have arrived before the answer to the write: then the line is already there.
      const saved = await ledger(scope, resetAt, key, old => withChosenFunds(old, chosen.current));
      setLines(saved);
      settleFunds(saved[key]);
      return await within(applied, echoWait, 'unavailable');
    } catch { chosen.current.delete(source); return false; }
  }
  // After a reset the entries created before it have no personal line, so no fund either.
  const counts = (entry: SyncedSharedEntry) => resetAt !== null && Date.parse(entry.created_at) > resetAt;
  // The one way an entry is written in a group, from its page and from "Dividi". The fund and the category of `data` stay on this device.
  async function saveEntry(id: string, data: SharedEntryData, previous?: SyncedSharedEntry, suggestion?: string): Promise<RoomSave> {
    const room = shown[data.group_id];
    if (!room || roomLocked(room)) return 'failed';
    const { group } = room;
    try {
      const { changeEntry } = await import('../../services/rooms');
      await changeEntry(room.db, room.uid, group, id, data, previous, [], suggestion);
    } catch (reason) { return data.merchant && (reason as { code?: unknown } | null)?.code === 'permission-denied' ? 'refused' : 'failed'; }
    // Who neither paid nor has a share has no personal line to record the fund in.
    const involved = data.payer_id === group.self_id || ownShare(group, data) > 0;
    const savedFund = previous && lines[room.cacheKey]?.find(l => l.source === id)?.entry.fund_id;
    if (!involved || (previous && !counts(previous)) || !(data.fund_id || savedFund || data.category_id)) return 'saved';
    return await chooseFund(group.id, id, (previous?.revision ?? 0) + 1, data.fund_id, data.category_id ?? undefined) ? 'saved' : 'unassigned';
  }
  return { saveEntry, counts, rooms: shown, requestCount, links, originals, redirects, messages: resetError ? { ...messages, reset: failure } : storageError ? { ...messages, storage: cacheError } : messages, lines, spending, merchants, cash, funded, host, saveLink, assign, moveToFund, retry: () => refresh(v => v + 1) };
}
export type Rooms = ReturnType<typeof useRooms>;
