import { useEffect, useRef, useState } from 'react';
import { Text, useTheme } from 'react-native-paper';
import { ActionRow, ListGroup, RowBody, RowDivider } from '../../components/ActionList';
import { useSnackbar } from '../../components/SnackbarHost';
import { iconShapes } from '../../components/SvgIcon';
import { alignCategoriesByName, archiveAsImport as asImport, type ImportData, type ImportPlan } from '../../domain/backup';
import { useI18n } from '../../i18n/I18nProvider';
import type { DataStore } from '../../services/dataStore';
import { localDatabaseName, openLocalDatabase } from '../../services/localDatabase';
import { createLocalStore, type LocalStore } from '../../services/localStore';
import { ImportPreview, planDelay } from '../backup/BackupActions';
import { message } from '../expenses/useRemoteExpenses';


// The Standard archive of this browser, if it was ever created: opening it would create an empty one otherwise. Browsers
// that cannot list their databases open it anyway (at worst an empty archive, which the Standard mode would create too).
async function localArchiveExists(): Promise<boolean> {
  const factory = globalThis.indexedDB as (IDBFactory & { databases?: () => Promise<{ name?: string }[]> }) | undefined;
  if (!factory) return false;
  if (typeof factory.databases !== 'function') return true;
  try { return (await factory.databases()).some((db) => db.name === localDatabaseName); } catch { return true; }
}

type Local = { state: 'loading' } | { state: 'absent' } | { state: 'error'; message: string } | { state: 'ready' };
type Direction = 'in' | 'out';
// `at`: this project's data when the plan was computed (`archive`).
type Preview = { direction: Direction; data: ImportData; plan: ImportPlan; at: unknown };

// "Archiviazione e backup", Advanced mode only: moves data between this Firebase project and the Standard archive of this
// browser, in either direction, on request. Never automatic, never a replacement: only what is missing is added
// (user's request, 21 November). The Standard mode never starts Firebase, so both directions live here.
// `shown`: the page is on screen. The device archive is looked at only from its first showing (the page is kept mounted).
// `archive`: a new identity at every change of this project's data; an open summary is then computed again.
export function ModeTransfer({ backend, enabled, shown, archive }: { backend: DataStore; enabled: boolean; shown: boolean; archive: unknown }) {
  const { t } = useI18n();
  const theme = useTheme();
  const notify = useSnackbar();
  const [local, setLocal] = useState<Local>({ state: 'loading' });
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const store = useRef<LocalStore | null>(null);
  const live = useRef(true);

  const openStore = async (): Promise<LocalStore> => {
    store.current ??= createLocalStore(await openLocalDatabase());
    return store.current;
  };
  const count = async () => {
    if (!store.current && !(await localArchiveExists())) { if (live.current) setLocal({ state: 'absent' }); return; }
    const snapshot = await (await openStore()).exportSnapshot();
    if (!live.current) return;
    setLocal(snapshot.expenses.length + snapshot.categories.length + snapshot.funds.length + snapshot.lists.length + snapshot.templates.length + snapshot.shared.groups.length + snapshot.trips.length === 0
      ? { state: 'absent' } : { state: 'ready' });
  };
  useEffect(() => {
    live.current = true;
    return () => { live.current = false; store.current?.close(); store.current = null; };
  }, []);
  const looked = useRef(false);
  useEffect(() => {
    if (!shown || looked.current) return;
    looked.current = true;
    void count().catch((reason: unknown) => { if (live.current) setLocal({ state: 'error', message: message(reason) }); });
  }, [shown]);

  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true); setStatus('');
    try { await work(); } catch (e) { if (live.current) setStatus(message(e)); } finally { if (live.current) setBusy(false); }
  };
  const latestArchive = useRef(archive);
  latestArchive.current = archive;
  // `in`, Standard → here: the device archive merged into this project. `out`, here → Standard: this project merged into the
  // device archive (created if it never was).
  const prepare = async (direction: Direction): Promise<Preview> => {
    const at = latestArchive.current;
    const device = await openStore();
    const [from, target] = direction === 'in' ? [device, backend] : [backend, device];
    const source = asImport(await from.exportSnapshot());
    const { data } = alignCategoriesByName(source, (await target.exportSnapshot()).categories);
    return { direction, data, plan: (await target.previewImport(data)).merge, at };
  };
  const start = (direction: Direction) => run(async () => {
    setPreview(null);
    const next = await prepare(direction);
    if (live.current) setPreview(next);
  });
  const stale = preview !== null && preview.at !== archive;
  useEffect(() => {
    if (!preview || !stale || busy) return undefined;
    let current = true;
    const timer = setTimeout(() => {
      prepare(preview.direction).then((next) => { if (current) setPreview(next); },
        (reason: unknown) => { if (current) { setPreview(null); setStatus(message(reason)); } });
    }, planDelay);
    return () => { current = false; clearTimeout(timer); };
  }, [preview, stale, archive, busy]);
  const merge = (current: Preview) => run(async () => {
    const target = current.direction === 'in' ? backend : await openStore();
    const { data } = current;
    await target.importRecords(data.expenses, data.categories, 'merge', data.funds, data.movements, data.lists, data.budget, data.merchants, data.templates, data.receipts, undefined, data.shared, data.currency, data.trips);
    if (!live.current) return;
    setPreview(null);
    notify(current.direction === 'in' ? "Dati della modalità Standard aggiunti a questo progetto." : "Dati copiati su questo dispositivo.");
    await count();
  });

  // No counts when the device has data (user's request, 22 November): only what keeps a button disabled is said.
  const summary = local.state === 'absent' ? t("Nessun dato sul dispositivo.")
    : local.state === 'error' ? t(local.message) : null;
  // The last row (the hairline and its space) only when there is something to say: a message, a preview or an error.
  const hasBody = summary !== null || preview !== null || status !== '';
  return (
    <ListGroup icon={iconShapes.swap} label={t("Dati della modalità Standard")}>
      <ActionRow icon={iconShapes.upload} title={t("Dal dispositivo a Firebase")} subtitle={t("Aggiungi a questo progetto i dati del dispositivo.")}
        disabled={!enabled || busy || local.state !== 'ready'} onPress={() => void start('in')} />
      <RowDivider />
      <ActionRow icon={iconShapes.download} tone="secondary" title={t("Da Firebase al dispositivo")} subtitle={t("Copia su questo dispositivo i dati del progetto.")}
        disabled={!enabled || busy || local.state === 'loading'} onPress={() => void start('out')} />
      {hasBody && <RowDivider />}
      {hasBody && <RowBody>
        {summary !== null && <Text variant="bodyMedium" accessibilityLiveRegion="polite">{summary}</Text>}
        {/* Few words (user's request, 22 November): the direction in the title, then only what is added; nothing to add →
            one sentence and "Chiudi". */}
        {preview && <ImportPreview plan={preview.plan} busy={busy || stale} enabled={enabled} onCancel={() => setPreview(null)} onMerge={() => void merge(preview)}
          mergeLabel="Aggiungi" listOnly
          title={preview.direction === 'in' ? "Da aggiungere a Firebase" : "Da aggiungere al dispositivo"}
          emptyText={preview.direction === 'in' ? "Firebase ha già tutti i dati del dispositivo." : "Il dispositivo ha già tutti i dati di Firebase."}
          blockedTitle="Impossibile unire i dati" />}
        {status !== '' && <Text variant="bodyMedium" accessibilityLiveRegion="polite" style={{ color: theme.colors.error }}>{t(status)}</Text>}
      </RowBody>}
    </ListGroup>
  );
}
