import { useCallback, useEffect, useMemo, useState } from 'react';
import { sortAiChats, type AiChat } from '../../domain/aiChat';
import type { DataStore } from '../../services/dataStore';
import { message } from '../expenses/useRemoteExpenses';
import { actionFailed, listenerFailed, listenerRecovered, noDataErrors, visibleError } from '../workspace/dataErrors';

// The saved chats of "AI", newest first, read only while the chat or the page of its settings is open.
export function useChats(backend: DataStore) {
  const [records, setRecords] = useState<AiChat[]>([]);
  const [ready, setReady] = useState(false);
  // The first answer may be this device's copy, not yet the server's.
  const [fromCache, setFromCache] = useState(true);
  const [errors, setErrors] = useState(noDataErrors);
  useEffect(() => backend.watchChats((s) => {
    setRecords(s.records); setFromCache(s.fromCache); setReady(true);
    setErrors((old) => listenerRecovered(old, 'chats'));
  }, (e) => { setRecords([]); setReady(false); setErrors((old) => listenerFailed(old, 'chats', message(e))); }), [backend]);
  useEffect(() => backend.onQueuedWriteError((reason) => setErrors((old) => actionFailed(old, message(reason)))), [backend]);
  const chats = useMemo(() => sortAiChats(records), [records]);
  const remove = useCallback((ids: readonly string[]) => backend.removeChats(ids), [backend]);
  return { chats, ready, fromCache, error: visibleError(errors), remove };
}
export type Chats = ReturnType<typeof useChats>;
