import { Dictation } from './Dictation';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Portal, Text, useTheme } from 'react-native-paper';
import { AppDialog as Dialog } from '../../components/AppDialog';
import { Button, ConfirmButton } from '../../components/Button';
import { SelectField } from '../../components/SelectField';
import { SwitchRow } from '../../components/SwitchRow';
import { TextField } from '../../components/TextField';
import { useSnackbar } from '../../components/SnackbarHost';
import type { Category } from '../../domain/category';
import { parseAmountMinor } from '../../domain/expense';
import { todayInRome } from '../../domain/policy';
import { applyQuickReply, prepareQuickWrite, quickPrompt, type QuickContext, type QuickRow, type QuickWrite } from '../../domain/quickAi';
import { aiErrors, aiSetupProblem, textPermission } from '../../domain/receiptAi';
import { recurrences, recurrenceLabels } from '../../domain/recurrence';
import type { SharedGroup } from '../../domain/sharedExpense';
import { useI18n } from '../../i18n/I18nProvider';
import type { DataStore } from '../../services/dataStore';
import { analyzeReceipt, isAbort } from '../../services/receiptAi';
import { glassSurface } from '../../theme/theme';
import { radius, spacing } from '../../theme/tokens';
import { ExpenseFields } from '../expenses/ExpenseFields';
import { message } from '../expenses/useRemoteExpenses';
import { FundField, type FundChoice } from '../funds/FundField';
import { useReceiptAi } from './aiSettings';

type Props = {
  categories: readonly Category[];
  choices: readonly FundChoice[];
  defaultFundId?: string;
  defaultCategoryId: string;
  groups: readonly SharedGroup[];
  backend: DataStore;
  ready: boolean;
  onClose: () => void;
};

function RowCard({ row, index, ctx, choices, disabled, update, remove }: {
  row: QuickRow; index: number; ctx: QuickContext; choices: readonly FundChoice[];
  disabled: boolean; update: (patch: Partial<QuickRow>) => void; remove: () => void;
}) {
  const { t, formatAmount, formatDate } = useI18n();
  const { colors } = useTheme();
  const checked = prepareQuickWrite(row, ctx);
  const issue = typeof checked === 'string' ? checked : null;
  const [editing, setEditing] = useState(false);
  const group = ctx.groups.find(g => g.id === row.groupId);
  const payer = group?.people.find(p => p.id === row.payerId);
  const amount = parseAmountMinor(row.amount);
  const types = [
    { value: 'expense', label: t("Spesa") }, { value: 'subscription', label: t("Abbonamento") },
    { value: 'shared', label: t("Spesa condivisa") },
  ] as const;
  const details = [
    types.find(x => x.value === row.kind)?.label,
    row.repeat && row.recurrence && t(recurrenceLabels[row.recurrence]),
    row.date && formatDate(row.date), ctx.categories.find(c => c.id === row.categoryId)?.label,
    !payer && ctx.funds.find(f => f.id === row.fundId)?.name,
  ].filter(Boolean).join(' · ');
  return <View style={[styles.card, glassSurface(colors)]}>
    <View style={styles.line}>
      <Text variant="titleMedium" style={{ flex: 1 }}>{index + 1}. {row.description || t("Descrizione")}</Text>
      <Text variant="titleMedium" style={{ color: colors.primary }}>{amount !== null ? formatAmount(amount) : '—'}</Text>
    </View>
    <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{details}</Text>
    {!!row.foreign && <Text>{t("Totale originale: {p0}. Inserisci il valore addebitato in euro.", { p0: row.foreign })}</Text>}
    {row.kind === 'shared' && group && <Text>{t("{p0} · Paga {p1} · Quote uguali per {p2}", {
      p0: group.name, p1: payer?.name ?? (row.payerId === group.self_id ? t("Tu") : '—'), p2: group.people.length + 1,
    })}</Text>}
    {issue && <Text style={{ color: colors.error }}>{t(issue)}</Text>}
    {editing && <>
      <SelectField panel whole disabled={disabled} label={t("Tipo")} value={row.kind} options={types}
        onChange={kind => update({ kind, repeat: kind === 'subscription', recurrence: '', groupId: '', payerId: '' })} />
      <ExpenseFields dense values={row} errors={{}} categories={ctx.categories} disabled={disabled}
        onChange={(field, value) => update({ [field]: field === 'date' && !value ? todayInRome() : value })} onBlur={() => {}} />
      {row.repeat && <SelectField panel whole label={t("Frequenza")} disabled={disabled} value={row.recurrence}
        options={recurrences.map(value => ({ value, label: t(recurrenceLabels[value]) }))} onChange={recurrence => update({ recurrence })} />}
      {row.kind === 'shared' && (ctx.groups.length === 0 ? <Text>{t("Attiva le spese condivise e crea un gruppo prima di registrarle.")}</Text> : <>
        <SelectField panel whole label={t("Gruppo")} disabled={disabled} value={row.groupId}
          options={ctx.groups.map(g => ({ value: g.id, label: g.name }))} onChange={groupId => update({ groupId, payerId: '' })} />
        {group && <SelectField panel whole label={t("Chi ha pagato?")} value={row.payerId} disabled={disabled}
          options={[{ value: group.self_id, label: t("Tu") }, ...group.people.map(p => ({ value: p.id, label: p.name }))]}
          onChange={payerId => update({ payerId })} />}
      </>)}
      {!payer && choices.length > 0 && <FundField choices={choices} value={row.fundId} disabled={disabled} onChange={fundId => update({ fundId })} />}
    </>}
    <View style={styles.line}>
      <Button mode="text" textColor={colors.error} disabled={disabled} onPress={remove}>{t("Rimuovi")}</Button>
      <Button mode="outlined" disabled={disabled} onPress={() => setEditing(!editing)}>{editing ? t("Fine") : t("Modifica")}</Button>
    </View>
  </View>;
}

export function QuickEntry({ categories, choices, groups, defaultFundId, defaultCategoryId, backend, ready, onClose }: Props) {
  const { t, locale } = useI18n();
  const { colors } = useTheme();
  const ai = useReceiptAi();
  const notify = useSnackbar();
  const ctx = { categories, groups, funds: choices.map(c => c.fund), defaultFundId, defaultCategoryId, settings: ai.settings };
  const [rows, setRows] = useState<QuickRow[]>([]);
  const [history, setHistory] = useState<string[]>([]);
  const [input, setInput] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);
  const sendingRef = useRef<AbortController | null>(null);
  const savingRef = useRef(false);
  useEffect(() => () => sendingRef.current?.abort(), []);
  const [listening, setListening] = useState(false);
  const busy = saving || sending || listening;
  const problem = aiSetupProblem(ai.settings) || (!ai.apiKey.trim() ? 'Inserisci la chiave API.' : '');
  const permission = textPermission(ai.settings);
  const ask = ai.settings.textConsent !== permission;
  const extra = [ai.settings.shareFunds && t("Fondi"), ai.settings.shareGroups && t("Gruppi")].filter(Boolean).join(', ');
  const send = async () => {
    const text = input.trim();
    if (!text || problem || sendingRef.current || savingRef.current) return;
    if (ask) ai.change({ textConsent: permission });
    const controller = new AbortController();
    sendingRef.current = controller;
    setSending(true);
    setError('');
    const today = todayInRome();
    try {
      const prompt = quickPrompt(text, rows, ctx, today, locale === 'it-IT' ? 'Italian' : 'English');
      const raw = await analyzeReceipt(ai.settings, ai.apiKey, null, prompt, controller.signal);
      if (controller.signal.aborted) return;
      setRows(applyQuickReply(raw, rows, ctx, today));
      setHistory(old => [...old.slice(-3), text]);
      setInput('');
    } catch (reason) {
      if (!isAbort(reason)) setError(reason instanceof Error ? reason.message : aiErrors.empty);
    } finally { sendingRef.current = null; setSending(false); }
  };
  const save = async () => {
    if (!ready || !rows.length || sendingRef.current || savingRef.current || input.trim()) return;
    const batch: QuickWrite[] = [];
    for (const row of rows) {
      const item = prepareQuickWrite(row, ctx);
      if (typeof item === 'string') { setError(item); return; }
      batch.push(item);
    }
    savingRef.current = true;
    setSaving(true);
    setError('');
    try {
      await backend.createQuickBatch(batch);
      notify(t("Voci registrate: {p0}", { p0: rows.length }));
      onClose();
    } catch (reason) { setError(message(reason)); }
    finally { savingRef.current = false; setSaving(false); }
  };
  const valid = rows.every(row => typeof prepareQuickWrite(row, ctx) !== 'string');
  return <Portal><Dialog visible unsaved={!!input.trim() || !!rows.length} dismissable={!saving} onDismiss={() => { if (!savingRef.current) onClose(); }}>
    <Dialog.Title>{t("Inserimento rapido")}</Dialog.Title>
    <View style={styles.content}>
      {history.map((line, i) => <View key={i} style={[styles.bubble, { backgroundColor: colors.secondaryContainer }]}>
        <Text style={{ color: colors.onSecondaryContainer }}>{line}</Text>
      </View>)}
      {!!rows.length && <Text variant="titleMedium" role="status">{t("Controlla le voci ({p0})", { p0: rows.length })}</Text>}
      {rows.map((row, i) => <RowCard key={row.id} index={i} row={row} choices={choices} ctx={ctx} disabled={busy}
        remove={() => { setError(''); setRows(old => old.filter(r => r.id !== row.id)); }}
        update={patch => { setError(''); setRows(old => old.map(r => r.id === row.id ? { ...r, ...patch } : r)); }} />)}
      <TextField label={rows.length ? t("Aggiungi o correggi") : t("Descrivi le spese")} lines={3} maxLength={4000}
        value={input} onChangeText={setInput} disabled={busy} />
      <Dictation busy={saving || sending} listening={listening} setListening={setListening} error={setError}
        append={text => {
          const next = input ? input.trimEnd() + ' ' + text : text;
          if (next.length > 4000) setError('Testo troppo lungo. Detta una frase più breve.');
          else setInput(next);
        }} />
      {ask && !problem && <View style={[styles.card, glassSurface(colors)]}>
        <Text>{t("Invio a {p0} il messaggio e le bozze aperte per interpretare le correzioni. Non invio audio né lo storico.", { p0: ai.destination })}</Text>
        <SwitchRow label={t("Suggerisci categorie")} supporting={t("Condividi i nomi delle categorie anche per le scansioni.")}
          value={!!ai.settings.shareCategories} disabled={busy}
          onChange={shareCategories => ai.change({ shareCategories, consent: '', textConsent: '', pdfConsent: '' })} />
        {!!extra && <Text>{t("Includi anche i nomi di: {p0}.", { p0: extra })}</Text>}
        <Text variant="bodySmall">{t("Il servizio applica le sue condizioni. Puoi revocare il consenso in Lista scansioni & AI.")}</Text>
      </View>}
      {!!(problem || error) && <Text role="alert" style={{ color: colors.error }}>{t(problem || error)}</Text>}
      <Button mode={rows.length ? 'outlined' : 'contained'} onPress={() => void send()} loading={sending}
        disabled={busy || !!problem || !input.trim()}>{ask ? t("Acconsento e invio") : t("Invia")}</Button>
      {!!rows.length && !valid && <Text role="status">{t("Completa le voci segnalate con Modifica.")}</Text>}
      {!!rows.length && !ready && <Text>{t("Le modifiche richiedono la connessione e dati sincronizzati.")}</Text>}
    </View>
    {!!rows.length && <Dialog.Actions>
      <ConfirmButton disabled={!ready || !valid || busy || !!input.trim()} loading={saving} onPress={() => void save()}>
        {t("Registra tutto ({p0})", { p0: rows.length })}
      </ConfirmButton>
    </Dialog.Actions>}
  </Dialog></Portal>;
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl, gap: spacing.md },
  card: { borderRadius: radius.group, padding: spacing.md, gap: spacing.sm },
  bubble: { alignSelf: 'flex-end', maxWidth: '92%', borderRadius: radius.group, padding: spacing.md },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
});
