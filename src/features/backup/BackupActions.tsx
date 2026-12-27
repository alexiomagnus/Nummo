import { useI18n } from '../../i18n/I18nProvider';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { Button, CancelButton } from '../../components/Button';
import { ActionRow, DeleteBox, ListGroup, RowBody, RowDivider, StatusRow } from '../../components/ActionList';
import { DeleteDialog } from '../../components/DeleteAction';
import { SwitchRow } from '../../components/SwitchRow';
import { useSnackbar } from '../../components/SnackbarHost';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { radius, spacing } from '../../theme/tokens';
import { useReducedMotion, useSizeClass } from '../../theme/useSizeClass';
import { csvOverlap, csvToImport, type CsvOverlap } from '../../domain/csvImport';
import { conflictPreview, exportCsv, makeBackup, parseBackup, type ImportData, type ImportPlan } from '../../domain/backup';
import { sharedSpending } from '../../domain/sharedExpense';
import { androidBridge, saveFileOnDevice, type SaveOutcome } from '../../services/androidApp';
import type { DataStore, ReplacementBackup } from '../../services/dataStore';
import { DeviceReset } from './DeviceReset';
import { message } from '../expenses/useRemoteExpenses';
// Guard against a wrong file, not a limit on the archive: 50 000 expenses make a backup of about 29 MB (5 MB, the earlier
// limit, refused archives above ~8 000 expenses that Nummo itself had exported; docs/avvio-prestazioni.md).
const maxFileBytes = 64_000_000;
const icon = (shape: string) => ({ size, color }: { size: number; color: string }) => <SvgIcon shape={shape} size={size} color={color} />;

// What a merge would do, before any write: the kinds of data it adds, or what blocks it (at most three names). Shared by
// the backup file and the move between modes (ModeTransfer). `source`: the file name or the other archive; `replace`: an
// extra action beside the merge (the file's "Sostituisci tutti i dati").
// `source` (a line under the title) and `emptyText` are optional: the move between modes (ModeTransfer) leaves out the line,
// says the direction in the title and lists only what is added; with nothing to add it shows `emptyText` and "Chiudi"
// alone, never a disabled button (user's request, 22 November: fewer words, clearer). The backup restore keeps all of it.
export function ImportPreview({ source, plan: merge, busy, enabled, onMerge, onCancel, replace, mergeLabel = "Unisci ai dati esistenti",
  title = "Riepilogo del ripristino", blockedTitle = "Impossibile unire il backup", emptyText, listOnly = false }: {
  source?: string; plan: ImportPlan; busy: boolean; enabled: boolean; onMerge: () => void; onCancel: () => void; replace?: ReactNode; mergeLabel?: string;
  title?: string; blockedTitle?: string; emptyText?: string; listOnly?: boolean;
}) {
  const { t } = useI18n();
  const theme = useTheme();
  const compact = useSizeClass() === 'compact';
  const hint = { color: theme.colors.onSurfaceVariant };
  const mergeBlocked = merge.conflicts.length > 0;
  // One line: only the kinds of data the merge would add.
  const added = [
    [merge.addExpenses.length, "1 spesa", "{p0} spese"], [merge.addCategories.length, "1 categoria", "{p0} categorie"],
    [merge.addFunds.length, "1 fondo", "{p0} fondi"], [merge.addMovements.length, "1 movimento", "{p0} movimenti"],
    [merge.addLists.length, "1 lista", "{p0} liste"], [merge.addMerchants.length, "1 esercente", "{p0} esercenti"],
    [merge.addTemplates.length, "1 template", "{p0} template"], [merge.addReceipts.length, "1 scontrino", "{p0} scontrini"],
    [merge.addSharedGroups.length, "1 gruppo", "{p0} gruppi"], [merge.addSharedEntries.length, "1 spesa condivisa o rimborso", "{p0} spese condivise e rimborsi"],
    [merge.addTrips.length, "1 viaggio", "{p0} viaggi"],
  ].filter(([n]) => (n as number) > 0).map(([n, one, many]) => (n === 1 ? t(one as string) : t(many as string, { p0: n as number })));
  const mergeEmpty = added.length === 0;
  // A blocked merge names what differs (the source's own names), at most three, then how many more.
  const conflicts = conflictPreview(merge.conflicts);
  const conflictNames = [...conflicts.shown.map((c) => c.kind === 'budget' ? t("Budget mensile") : c.kind === 'currency' ? t("Valuta: {p0}", { p0: c.label }) : c.label || (c.kind === 'sharedEntry' ? t("Rimborso") : '') || t("Movimento senza nota")),
    ...(conflicts.more > 0 ? [t("altri {p0}", { p0: conflicts.more })] : [])].join(' • ');
  const missing = merge.missingFundReferences + merge.missingCategoryReferences;
  if (emptyText && mergeEmpty && !mergeBlocked && !replace) return <View style={[styles.preview, { backgroundColor: theme.colors.elevation.level2 }]} accessibilityRole="alert">
    <Text variant="bodyLarge">{t(emptyText)}</Text>
    <View style={[styles.buttons, compact && styles.buttonsCompact]}>
      <CancelButton disabled={busy} onPress={onCancel}>{t("Chiudi")}</CancelButton>
    </View>
  </View>;
  return <View style={[styles.preview, { backgroundColor: theme.colors.elevation.level2 }]} accessibilityRole="alert">
    <View style={styles.lines}>
      <Text variant="titleSmall">{mergeBlocked ? t(blockedTitle) : t(title)}</Text>
      {source !== undefined && <Text variant="bodySmall" numberOfLines={1} style={hint}>{source}</Text>}
    </View>
    <Text variant="bodyLarge">
      {mergeBlocked ? (merge.conflicts.length === 1 ? t("1 elemento è diverso dai dati salvati.")
        : t("{p0} elementi sono diversi dai dati salvati.", { p0: merge.conflicts.length }))
        : mergeEmpty ? t("Niente da aggiungere: dati già presenti.")
        : listOnly ? added.join(' • ')
        : t("Da aggiungere: {p0}", { p0: added.join(' • ') })}</Text>
    {mergeBlocked && <Text variant="bodyMedium" numberOfLines={3}>{conflictNames}</Text>}
    {!mergeBlocked && missing > 0 && <Text variant="bodySmall" style={hint}>
      {missing === 1 ? t("1 riferimento a fondi o categorie mancanti.") : t("{p0} riferimenti a fondi o categorie mancanti.", { p0: missing })}</Text>}
    <View style={[styles.buttons, compact && styles.buttonsCompact]}>
      {!mergeBlocked && <Button style={pill} disabled={busy || !enabled || mergeEmpty} mode="contained" icon={icon(iconShapes.upload)} onPress={onMerge}>{t(mergeLabel)}</Button>}
      {replace}
      <CancelButton disabled={busy} onPress={onCancel}>{t("Annulla")}</CancelButton>
    </View>
  </View>;
}
// In the Android app (no downloads in a WebView) the system's "save as" sheet picks where the file goes, Drive included.
// The outcome is the app's; a browser only starts the download and cannot tell more: it counts as ok.
export async function download(name: string, content: string, type: string): Promise<SaveOutcome> {
  const bridge = androidBridge();
  if (bridge) return saveFileOnDevice(bridge, name, type, content);
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'ok';
}
// What to tell when a file is not known to be saved (null: saved).
export function unsavedReason(outcome: SaveOutcome): string | null {
  if (outcome === 'ok') return null;
  if (outcome === 'cancelled') return "Salvataggio annullato: il file non è stato salvato.";
  if (outcome === 'unknown') return "Controlla che il file sia stato salvato. Aggiorna l’app Android per averne conferma.";
  return "Impossibile salvare il file. Riprova.";
}
// Why a backup just made could not be imported again (null: it can). Checked before it counts as a copy: after it the user may delete everything.
export function unreadableBackup(json: string): string | null {
  if (new Blob([json]).size > maxFileBytes) return 'File troppo grande (massimo 64 MB).';
  try { parseBackup(JSON.parse(json)); return null; } catch (reason) { return message(reason); }
}
// The full JSON backup, as a download. Returns the time of the copy, or throws when the Android app does not confirm the file:
// only a saved copy may count as the last backup.
export async function saveBackup(backend: DataStore): Promise<ReplacementBackup> {
  const at = new Date();
  const json = makeBackup(await backend.exportSnapshot(), at);
  const unsaved = unsavedReason(await download('nummo-backup.json', json, 'application/json'));
  if (unsaved) throw new Error(unsaved);
  // The file is saved all the same (it holds the data), but it is not reported as a backup.
  if (unreadableBackup(json)) throw new Error('Il file è stato salvato, ma Nummo non riuscirebbe a ripristinarlo: non eliminare i dati.');
  return { at: at.toISOString(), json };
}
export const downloadBackup = async (backend: DataStore): Promise<string> => (await saveBackup(backend)).at;
// `at`: the archive the plan was computed on; `reload`: the same file against the archive as it is now. `include`: also the CSV rows
// that look already saved.
type Preview = { file: string; data: ImportData; merge: ImportPlan; replace: ImportPlan; csv?: CsvOverlap; note: string; include: boolean;
  at: unknown; reload: (include: boolean) => Promise<Preview> };
// Wait before computing a plan again: a deletion or a sync changes several collections in a row.
export const planDelay = 300;

// `onBackupDownloaded`: told when a full backup download has started (Standard mode: it resets the backup reminder).
// `archive`: a new identity at every change of the archive's data; an open summary is then computed again (audit of 24 December).
export function BackupActions({ backend, enabled, archive, onBackupDownloaded, scope }: { scope: string; backend: DataStore; enabled: boolean; archive: unknown; onBackupDownloaded?: (at: string) => void }) {
  const { t } = useI18n();
  const theme = useTheme();
  const notify = useSnackbar();
  const compact = useSizeClass() === 'compact';
  const beside = compact ? undefined : styles.beside;
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const latestArchive = useRef(archive);
  latestArchive.current = archive;
  // Out of date until computed again: neither "Unisci" nor "Sostituisci" on figures that are no longer true.
  const stale = preview !== null && preview.at !== archive;
  useEffect(() => {
    if (!preview || !stale || busy) return undefined;
    let current = true;
    const timer = setTimeout(() => {
      preview.reload(preview.include).then((next) => { if (current) setPreview(next); },
        (reason: unknown) => { if (current) { setPreview(null); setConfirmReplace(false); setStatus(message(reason)); } });
    }, planDelay);
    return () => { current = false; clearTimeout(timer); };
  }, [preview, stale, archive, busy]);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [confirmWipe, setConfirmWipe] = useState(false);
  // A backup downloaded from the confirmation dialog now open (reset at every opening).
  const [savedBefore, setSavedBefore] = useState(false);
  const [saving, setSaving] = useState(false);
  const [offerError, setOfferError] = useState('');
  const requireRecovery = backend.kind === 'firestore';
  const [recovery, setRecovery] = useState<ReplacementBackup | null>(null);
  const [recoveryVerified, setRecoveryVerified] = useState(false);
  const [recoveryError, setRecoveryError] = useState('');
  const clearRecovery = () => { setRecovery(null); setRecoveryVerified(false); setRecoveryError(''); };
  const downloadRecovery = async () => {
    if (saving) return;
    setSaving(true); clearRecovery();
    try {
      const at = new Date();
      const json = makeBackup(await backend.exportSnapshot(), at);
      const unreadable = unreadableBackup(json);
      if (unreadable) throw new Error(unreadable);
      // An older app does not answer (`unknown`): the check of the saved file, which follows, settles it.
      const outcome = await download('nummo-recupero.json', json, 'application/json');
      const unsaved = outcome === 'unknown' ? null : unsavedReason(outcome);
      if (unsaved) throw new Error(unsaved);
      setRecovery({ json, at: at.toISOString() });
    } catch (error) { setRecoveryError(message(error)); }
    finally { setSaving(false); }
  };
  const verifyRecovery = () => {
    if (!recovery || saving) return;
    const input = document.createElement('input');
    input.type = 'file'; input.accept = '.json,application/json';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      setSaving(true); setRecoveryError('');
      try {
        if (file.size !== new Blob([recovery.json]).size || await file.text() !== recovery.json) {
          throw new Error('Il file non corrisponde alla copia di recupero appena esportata.');
        }
        setRecoveryVerified(true);
      } catch (error) { setRecoveryError(message(error)); }
      finally { setSaving(false); }
    };
    input.click();
  };
  // The preview appears below the buttons, often out of sight on phones: bring it into view when a file has been read
  // (only as far as needed; no animation with reduced motion).
  const reduceMotion = useReducedMotion();
  const previewRef = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => {
    const node = previewRef.current as unknown;
    if (preview && typeof HTMLElement !== 'undefined' && node instanceof HTMLElement)
      node.scrollIntoView({ block: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth' });
  }, [preview?.file, reduceMotion]);
  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true); setStatus('');
    try { await work(); } catch (e) { setStatus(message(e)); } finally { setBusy(false); }
  };
  const exportCsvFile = () => run(async () => {
    const data = await backend.exportSnapshot();
    const unsaved = unsavedReason(await download('nummo-transazioni.csv', exportCsv(data.expenses, data.categories, undefined, data.funds, data.merchants, data.shared, data.currency, data.trips), 'text/csv;charset=utf-8'));
    if (unsaved) throw new Error(unsaved);
    notify("CSV delle transazioni esportato.");
  });
  const exportBackup = () => run(async () => {
    const at = await downloadBackup(backend);
    notify("Backup completo esportato.");
    onBackupDownloaded?.(at);
  });
  // Before a deletion Nummo asks, it does not download on its own (user's request, 22 November): the dialog offers the full
  // backup, which counts as any other backup download.
  const backupFirst = async () => {
    if (saving) return;
    setSaving(true); setOfferError('');
    try { const at = await downloadBackup(backend); setSavedBefore(true); onBackupDownloaded?.(at); }
    catch (e) { setOfferError(message(e)); } finally { setSaving(false); }
  };
  const offerBackup = <View style={styles.offer}>
    <Text variant="bodyMedium">{t("Vuoi prima scaricare un backup dei dati attuali?")}</Text>
    <Button mode="contained-tonal" style={pill} loading={saving} disabled={saving || savedBefore}
      icon={icon(savedBefore ? iconShapes.check : iconShapes.download)} onPress={() => void backupFirst()}>
      {savedBefore ? t("Backup scaricato") : t("Scarica backup (JSON)")}</Button>
    {offerError !== '' && <Text accessibilityRole="alert" style={{ color: theme.colors.error }}>{t(offerError)}</Text>}
  </View>;
  const readCsv = async (file: string, text: string, include: boolean): Promise<Preview> => {
    const at = latestArchive.current;
    const saved = await backend.exportSnapshot();
    const result = csvToImport(text, saved);
    if (result.data.expenses.length === 0) throw new Error(result.skipped.length ? "Nessuna riga del file si può importare." : "Il file non contiene righe.");
    const notes: string[] = [];
    if (result.skipped.length) {
      const first = result.skipped[0]!;
      notes.push(t("{p0} righe non importate (riga {p1}: {p2})", { p0: result.skipped.length, p1: first.line, p2: t(first.reason) }));
    }
    if (result.unknownFunds.length) notes.push(t("Fondi non trovati, spese importate senza fondo: {p0}", { p0: result.unknownFunds.slice(0, 3).join(', ') }));
    const overlap = csvOverlap(result.data, [...saved.expenses, ...sharedSpending(saved.shared)]);
    if (overlap.edited) notes.push(overlap.edited === 1 ? t("1 spesa già importata e poi modificata resta com’è.")
      : t("{p0} spese già importate e poi modificate restano come sono.", { p0: overlap.edited }));
    notes.push(t("Ogni riga diventa una spesa singola, anche se ripetuta."));
    const data = include ? overlap.all : overlap.fresh;
    return { file, data, csv: overlap, include, note: notes.join(' '), at, reload: (next) => readCsv(file, text, next), ...await backend.previewImport(data) };
  };
  const readBackup = async (file: string, data: ImportData): Promise<Preview> => {
    const at = latestArchive.current;
    return { file, data, include: false, note: '', at, reload: () => readBackup(file, data), ...await backend.previewImport(data) };
  };
  // CSV import (user's request, 27 November): one-off expenses only, merged like a backup (nothing overwritten, no replace).
  const pickCsv = () => {
    const input = document.createElement('input'); input.type = 'file'; // Android files a .csv in Downloads as text/comma-separated-values, and up to APK 1.0.15 its picker greyed it out for any list of
    // types: in the app that type is asked for alone (audit of 24 December).
    input.accept = androidBridge() ? 'text/comma-separated-values' : '.csv,text/csv';
    input.onchange = () => { void run(async () => {
      setPreview(null);
      const file = input.files?.[0]; if (!file) return;
      if (file.size > maxFileBytes) throw new Error("File troppo grande (massimo 64 MB).");
      setPreview(await readCsv(file.name, await file.text(), false));
    }); }; input.click();
  };
  // The rows that look already saved: left out unless the user asks for them.
  const includeDuplicates = (include: boolean) => run(async () => {
    if (!preview?.csv) return;
    const data = include ? preview.csv.all : preview.csv.fresh;
    setPreview({ ...preview, include, data, ...await backend.previewImport(data) });
  });
  const pick = () => {
    const input = document.createElement('input'); input.type = 'file'; input.accept = '.json,application/json';
    input.onchange = () => { void run(async () => {
      setPreview(null);
      const file = input.files?.[0]; if (!file) return;
      if (file.name.toLowerCase().endsWith('.csv')) throw new Error("Per importare un CSV usa Importa transazioni (CSV).");
      if (file.size > maxFileBytes) throw new Error("File troppo grande (massimo 64 MB).");
      let json: unknown;
      try { json = JSON.parse(await file.text()); } catch { throw new Error("Il file non è un backup JSON valido."); }
      setPreview(await readBackup(file.name, parseBackup(json)));
    }); }; input.click();
  };
  const replace = preview?.replace;
  const duplicates = preview?.csv?.duplicates ?? [];
  // Replace: what goes and what is written (new or different items, merchants included).
  const removed = replace ? replace.removeExpenseIds.length + replace.removeCategoryIds.length + replace.removeFundIds.length
    + replace.removeMovementIds.length + replace.removeListIds.length + replace.removeMerchantIds.length + replace.removeTemplateIds.length + replace.removeReceiptIds.length
    + replace.removeSharedGroupIds.length + replace.removeSharedEntryIds.length + replace.removeTripIds.length : 0;
  const written = replace ? replace.addExpenses.length + replace.addCategories.length + replace.addFunds.length
    + replace.addMovements.length + replace.addLists.length + replace.addMerchants.length + replace.addTemplates.length + replace.addReceipts.length
    + replace.addSharedGroups.length + replace.addSharedEntries.length + replace.addTrips.length : 0;
  const finish = () => { setPreview(null); notify("Importazione completata."); };
  // Two tiles of the page's grid (27 November, on request: the card of loose buttons was redone as grouped rows, like "Info").
  // "Elimina tutte le spese" is a box of its own like the one of Templates (25 December, on request).
  return <>
    <ListGroup icon={iconShapes.download} label={t("Backup")}>
      <ActionRow icon={iconShapes.download} title={t("Scarica backup (JSON)")} subtitle={t("Il file contiene anche i dettagli degli scontrini. Conservalo al sicuro.")}
        disabled={!enabled || busy} onPress={() => void exportBackup()} />
      <RowDivider />
      <ActionRow icon={iconShapes.upload} tone="secondary" title={t("Importa backup (JSON)")} subtitle={t("Aggiungi o sostituisci i dati da un file.")}
        disabled={!enabled || busy} onPress={pick} />
      <RowDivider />
      <ActionRow icon={iconShapes.upload} tone="tertiary" title={t("Importa transazioni (CSV)")} subtitle={t("Aggiungi le spese da un foglio di calcolo.")}
        disabled={!enabled || busy} onPress={pickCsv} />
      <RowDivider />
      <ActionRow icon={iconShapes.list} tone="tertiary" title={t("Esporta transazioni (CSV)")} subtitle={t("Per consultarle in un foglio di calcolo.")}
        disabled={!enabled || busy} onPress={() => void exportCsvFile()} />
      {(preview || status !== '') && <>
        <RowDivider />
        <RowBody>
          {preview && <View ref={previewRef}>
            <ImportPreview source={preview.file} plan={preview.merge} busy={busy || stale} enabled={enabled} onCancel={() => setPreview(null)}
              onMerge={() => void run(async () => {
                await backend.importRecords(preview.data.expenses, preview.data.categories, 'merge', preview.data.funds, preview.data.movements, preview.data.lists, preview.data.budget, preview.data.merchants, preview.data.templates, preview.data.receipts, undefined, preview.data.shared, preview.data.currency, preview.data.trips); finish();
              })}
              replace={preview.csv ? undefined : <Button style={pill} disabled={busy || stale || !enabled} mode="outlined" icon={icon(iconShapes.upload)} onPress={() => { setSavedBefore(false); setOfferError(''); clearRecovery(); setConfirmReplace(true); }}>{t("Sostituisci tutti i dati")}</Button>} />
          </View>}
          {duplicates.length > 0 && <SwitchRow value={preview?.include ?? false} disabled={!enabled || busy || stale}
            label={duplicates.length === 1 ? t("Aggiungi anche 1 spesa forse già presente") : t("Aggiungi anche {p0} spese forse già presenti", { p0: duplicates.length })}
            supporting={`${t("Stessa data, importo e descrizione:")} ${[...new Set(duplicates)].slice(0, 3).join(' • ')}`} onChange={(value) => void includeDuplicates(value)} />}
          {preview && preview.note !== '' && <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>{preview.note}</Text>}
          {status !== '' && <Text variant="bodyMedium" accessibilityLiveRegion="polite" style={{ color: theme.colors.error }}>{t(status)}</Text>}
        </RowBody>
      </>}
    </ListGroup>
    {/* Only the expenses (user's request, 22 November): categories, funds, lists, templates and merchants stay. */}
    {/* Side by side with the reset from medium, one under the other on phones (27 December, on request). */}
    <View style={[styles.deletions, !compact && styles.deletionsRow]}>
      <DeleteBox style={beside} label={t("Elimina tutte le spese")} disabled={!enabled || busy} onDelete={() => { setSavedBefore(false); setOfferError(''); setConfirmWipe(true); }}>
        <StatusRow icon={iconShapes.trash} title={t("Elimina le spese")} subtitle={t("Restano categorie, fondi, liste, esercenti e spese condivise.")} />
      </DeleteBox>
      <DeviceReset store={backend} scope={scope} disabled={requireRecovery && !enabled} save={saveBackup} onBackupDownloaded={onBackupDownloaded} style={beside} />
    </View>
    <DeleteDialog visible={confirmReplace} name={t("i dati esistenti")} title={t("Sostituire tutti i dati?")} confirmLabel={t("Sostituisci")}
      description={replace && t("Elementi da eliminare: {p0}. Da scrivere: {p1}.", { p0: removed, p1: written })}
      confirmDisabled={saving || stale || (requireRecovery && !recoveryVerified)}
      onDismiss={() => { if (!saving) { setConfirmReplace(false); clearRecovery(); } }}
      onConfirm={async () => {
        if (!preview || stale || busy || saving || (requireRecovery && (!recovery || !recoveryVerified))) return false;
        setBusy(true); setStatus('');
        try {
          await backend.importRecords(preview.data.expenses, preview.data.categories, 'replace', preview.data.funds, preview.data.movements, preview.data.lists, preview.data.budget, preview.data.merchants, preview.data.templates, preview.data.receipts, recovery ?? undefined, preview.data.shared, preview.data.currency, preview.data.trips);
          finish(); return true;
        } catch (e) { setStatus(message(e)); return true; } finally { setBusy(false); }
      }}>{requireRecovery ? <View style={styles.offer}>
        <Text variant="bodyMedium">{t("Scarica la copia di recupero e seleziona il file salvato per verificarlo. Conservalo fino al completamento.")}</Text>
        <Button mode="contained-tonal" style={pill} loading={saving && !recovery} disabled={saving || recoveryVerified}
          onPress={() => void downloadRecovery()}>{t("Scarica copia di recupero")}</Button>
        {recovery && <Button mode="outlined" style={pill} loading={saving} disabled={saving || recoveryVerified}
          onPress={verifyRecovery}>{recoveryVerified ? t("Copia di recupero verificata") : t("Verifica il file salvato")}</Button>}
        {recoveryError && <Text accessibilityRole="alert" style={{ color: theme.colors.error }}>{t(recoveryError)}</Text>}
      </View> : offerBackup}</DeleteDialog>
    <DeleteDialog visible={confirmWipe} name={t("tutte le spese")} title={t("Eliminare tutte le spese?")} confirmLabel={t("Elimina tutte")}
      description={t("Si eliminano tutte le spese e gli abbonamenti.")}
      confirmDisabled={saving}
      onDismiss={() => { if (!saving) setConfirmWipe(false); }}
      onConfirm={async () => {
        if (busy || saving) return false;
        setBusy(true); setStatus('');
        try {
          const removed = await backend.removeAllExpenses();
          notify(removed === 1 ? t("1 spesa eliminata.") : t("{p0} spese eliminate.", { p0: removed }));
          return true;
        } catch (e) { setStatus(message(e)); return true; } finally { setBusy(false); }
      }}>{offerBackup}</DeleteDialog>
  </>;
}

const styles = StyleSheet.create({
  // Note under the buttons, a little further from them than the buttons are from each other (user's request, 21 November).
  offer: { gap: spacing.md },
  deletions: { gap: spacing.xl },
  deletionsRow: { flexDirection: 'row', alignItems: 'stretch', gap: spacing.lg },
  beside: { flex: 1, minWidth: 0 },
  lines: { gap: 2 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  buttonsCompact: { flexDirection: 'column', flexWrap: 'nowrap', alignItems: 'stretch' },
  preview: { borderRadius: radius.card, padding: spacing.lg, gap: spacing.sm },
});

// Every button of the "Archiviazione e backup" page is a pill (user's request, 24 November).
const pill = { borderRadius: radius.pill };
