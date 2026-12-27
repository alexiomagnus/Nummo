import { useEffect, useState } from 'react';
import type { SyncedTrip, TripData } from '../../domain/trip';
import type { DataStore } from '../../services/dataStore';
import { message } from '../expenses/useRemoteExpenses';
import { actionCleared, actionFailed, listenerFailed, noDataErrors, snapshotReceived, visibleError } from '../workspace/dataErrors';

// The trips of the archive. Mutations report success only once confirmed, like the shared groups.
export function useRemoteTrips(backend: DataStore) {
  const [trips, setTrips] = useState<SyncedTrip[]>([]);
  const [ready, setReady] = useState(false);
  const [errors, setErrors] = useState(noDataErrors);
  const [sync, setSync] = useState({ fromCache: true, pending: false });
  useEffect(() => backend.watchTrips((s) => {
    setTrips(s.records); setReady(true); setErrors((old) => snapshotReceived(old, 'trips')); setSync({ fromCache: s.fromCache, pending: s.pending });
  }, (e) => { setTrips([]); setReady(false); setErrors((old) => listenerFailed(old, 'trips', message(e))); }), [backend]);
  const mutate = async (action: () => Promise<unknown>) => {
    try { await action(); setErrors(actionCleared); return true; }
    catch (e) { setErrors((old) => actionFailed(old, message(e))); return false; }
  };
  return {
    trips, ready, sync, error: visibleError(errors), clearError: () => setErrors(actionCleared),
    // The ID comes from the open editor, so a repeated press never adds a second trip.
    save: (id: string, data: TripData, previous?: SyncedTrip) => mutate(() => backend.saveTrip(id, data, previous)),
    remove: (trip: SyncedTrip) => mutate(() => backend.removeTrip(trip)),
  };
}
export type RemoteTrips = ReturnType<typeof useRemoteTrips>;
