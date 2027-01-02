import { useEffect, useMemo, useState } from 'react';
import { sharedCash, sharedMerchants, sharedSpending, sortSharedGroups, type SharedEntryData, type SharedGroupData, type SyncedSharedEntry, type SyncedSharedGroup } from '../../domain/sharedExpense';
import type { Currency } from '../../domain/currency';
import type { DataStore } from '../../services/dataStore';
import { useRooms } from './useRooms';
import { message } from '../expenses/useRemoteExpenses';
import { actionCleared, actionFailed, listenerFailed, noDataErrors, snapshotReceived, visibleError } from '../workspace/dataErrors';

// Groups of shared expenses and their entries, from two listeners, with what they add to the rest of the app: the owner's share
// as spending and the money moved in the funds (sharedExpense.ts). Mutations report success only once confirmed, like the funds.
export function useRemoteShared(backend: DataStore, currency: Currency, uid: string) {
  const rooms = useRooms(uid, backend.kind === 'local', currency);
  const [groups, setGroups] = useState<SyncedSharedGroup[]>([]);
  const [entries, setEntries] = useState<SyncedSharedEntry[]>([]);
  const [groupsReady, setGroupsReady] = useState(false);
  const [entriesReady, setEntriesReady] = useState(false);
  const [errors, setErrors] = useState(noDataErrors);
  const [groupSync, setGroupSync] = useState({ fromCache: true, pending: false });
  const [entrySync, setEntrySync] = useState({ fromCache: true, pending: false });
  useEffect(() => backend.watchSharedGroups((s) => {
    setGroups(sortSharedGroups(s.records)); setGroupsReady(true); setErrors((old) => snapshotReceived(old, 'sharedGroups')); setGroupSync({ fromCache: s.fromCache, pending: s.pending });
  }, (e) => { setGroups([]); setGroupsReady(false); setErrors((old) => listenerFailed(old, 'sharedGroups', message(e))); }), [backend]);
  useEffect(() => backend.watchSharedEntries((s) => {
    setEntries(s.records); setEntriesReady(true); setErrors((old) => snapshotReceived(old, 'sharedEntries')); setEntrySync({ fromCache: s.fromCache, pending: s.pending });
  }, (e) => { setEntries([]); setEntriesReady(false); setErrors((old) => listenerFailed(old, 'sharedEntries', message(e))); }), [backend]);
  const spending = useMemo(() => [...sharedSpending({ groups, entries }, currency), ...rooms.spending], [groups, entries, currency, rooms.spending]);
  const merchants = useMemo(() => new Map([...sharedMerchants({ groups, entries }), ...rooms.merchants]), [groups, entries, rooms.merchants]);
  const cash = useMemo(() => [...sharedCash({ groups, entries }), ...rooms.cash], [groups, entries, rooms.cash]);
  // The entries that name a fund, in the personal groups and on this device for the synced ones: what the deletion of a fund leaves without one.
  const funded = useMemo(() => {
    const known = new Set(groups.map((group) => group.id));
    return { own: entries.filter((entry) => entry.fund_id !== null && known.has(entry.group_id)), synced: rooms.funded };
  }, [groups, entries, rooms.funded]);
  const mutate = async (action: () => Promise<unknown>) => {
    try { await action(); setErrors(actionCleared); return true; }
    catch (e) { setErrors((old) => actionFailed(old, message(e))); return false; }
  };
  return {
    rooms, groups, entries, spending, merchants, cash, funded, error: visibleError(errors), ready: groupsReady && entriesReady,
    sync: { fromCache: groupSync.fromCache || entrySync.fromCache, pending: groupSync.pending || entrySync.pending },
    clearError: () => setErrors(actionCleared),
    // The IDs come from the open editor, so a repeated press never adds a second record.
    saveGroup: (id: string, data: SharedGroupData, previous?: SyncedSharedGroup) => mutate(() => backend.saveSharedGroup(id, data, previous)),
    removeGroup: (group: SyncedSharedGroup) => mutate(() => backend.removeSharedGroup(group)),
    saveEntry: (id: string, data: SharedEntryData, previous?: SyncedSharedEntry) => mutate(() => backend.saveSharedEntry(id, data, previous)),
    removeEntry: (entry: SyncedSharedEntry, repayments?: readonly SyncedSharedEntry[]) => mutate(() => backend.removeSharedEntry(entry, repayments)),
  };
}
export type RemoteShared = ReturnType<typeof useRemoteShared>;
