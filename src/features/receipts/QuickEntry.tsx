import { useDictation } from './useDictation';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { ActivityIndicator, Portal, Text, useTheme } from 'react-native-paper';
import { AppDialog as Dialog } from '../../components/AppDialog';
import { Button, CancelButton, ConfirmButton } from '../../components/Button';
import { SelectField } from '../../components/SelectField';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { SwitchRow } from '../../components/SwitchRow';
import { TextField } from '../../components/TextField';
import { useSnackbar } from '../../components/SnackbarHost';
import type { Category } from '../../domain/category';
import { parseAmountMinor } from '../../domain/expense';
import { todayInRome } from '../../domain/policy';
import { applyQuickReply, prepareQuickWrite, quickPrompt, type QuickContext, type QuickRow, type QuickWrite } from '../../domain/quickAi';
import { aiErrors, aiProviderLabels, aiSetupProblem, textPermission } from '../../domain/receiptAi';
import { recurrences, recurrenceLabels } from '../../domain/recurrence';
import type { SharedGroup } from '../../domain/sharedExpense';
import { useI18n } from '../../i18n/I18nProvider';
import type { DataStore } from '../../services/dataStore';
import { analyzeReceipt, isAbort } from '../../services/receiptAi';
import { glassSurface } from '../../theme/theme';
import { layout, radius, spacing } from '../../theme/tokens';
import { useSizeClass } from '../../theme/useSizeClass';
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
  // The scan of a purchase, opened over the chat.
  onScan: () => void;
  // Whether closing would lose something: a message being written or entries not saved yet.
  onPending?: (pending: boolean) => void;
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

// A round action inside the message box. `filled`: the one that matters now (send, or stop listening).
function BoxAction({ icon, label, filled = false, disabled, onPress }: { icon: string; label: string; filled?: boolean; disabled: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  const color = filled ? colors.onPrimary : colors.onSurfaceVariant;
  return <StateLayerPressable layerColor={color} radius={radius.pill} accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress}
    {...({ title: label } as object)} style={[styles.action, filled && { backgroundColor: colors.primary }]}>
    <SvgIcon shape={icon} size={24} color={color} />
  </StateLayerPressable>;
}

// "AI" of Nuova spesa, laid out like a chat (26 December, on request: one button and one screen in place of "Inserimento rapido"
// and "Scansiona acquisto"). Empty, a greeting and the message box: at the foot of the screen on phones, in the middle from medium. Then
// the messages, the entries read and, under them, what saves them. The camera in the box opens the scan as it was.
export function QuickEntry({ categories, choices, groups, defaultFundId, defaultCategoryId, backend, ready, onScan, onPending, onClose }: Props) {
  const { t, locale } = useI18n();
  const { colors } = useTheme();
  const ai = useReceiptAi();
  const notify = useSnackbar();
  const ctx = { categories, groups, funds: choices.map(c => c.fund), defaultFundId, defaultCategoryId, settings: ai.settings };
  const [rows, setRows] = useState<QuickRow[]>([]);
  const [history, setHistory] = useState<string[]>([]);
  const [input, setInput] = useState('');
  // The message on its way, shown as sent; it goes back into the box if it fails.
  const [pending, setPending] = useState('');
  // The consent is asked after the first message, in the conversation.
  const [asking, setAsking] = useState(false);
  const [focused, setFocused] = useState(false);
  const wide = useSizeClass() !== 'compact';
  const pointerFine = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches !== true;
  const thread = useRef<ScrollViewInstance>(null);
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
  const send = async (agreed = false) => {
    const text = input.trim();
    if (!text || problem || listening || sendingRef.current || savingRef.current) return;
    if (ask && !agreed) {
      // The keyboard would cover what is being asked.
      (document.activeElement as HTMLElement | null)?.blur();
      setAsking(true);
      return;
    }
    if (ask) ai.change({ textConsent: permission });
    setAsking(false);
    setInput('');
    setPending(text);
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
    } catch (reason) {
      setInput(text);
      if (!isAbort(reason)) setError(reason instanceof Error ? reason.message : aiErrors.empty);
    } finally { sendingRef.current = null; setSending(false); setPending(''); }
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
  const dictation = useDictation({ busy: saving || sending, listening, setListening, error: setError,
    append: text => {
      const next = input ? input.trimEnd() + ' ' + text : text;
      if (next.length > 4000) setError('Testo troppo lungo. Detta una frase più breve.');
      else setInput(next);
    } });
  const unsaved = !!input.trim() || !!pending || !!rows.length;
  useEffect(() => { onPending?.(unsaved); }, [unsaved]);
  const consent = asking && ask && !problem;
  const failure = problem || error;
  const empty = !history.length && !rows.length && !pending && !consent;
  // What arrives last is at the end of the conversation.
  useEffect(() => { if (!empty) thread.current?.scrollToEnd({ animated: true }); }, [history.length, pending, consent, failure]);
  const bubble = (line: string, key: string) => <View key={key} style={[styles.bubble, { backgroundColor: colors.secondaryContainer }]}>
    <Text variant="bodyLarge" style={{ color: colors.onSecondaryContainer }}>{line}</Text>
  </View>;
  return <Portal><Dialog visible label={t("AI")} focusTextEntry={pointerFine} unsaved={unsaved} dismissable={!saving} onDismiss={() => { if (!savingRef.current) onClose(); }}>
    <Dialog.ScrollArea style={styles.chat}>
      <ScrollView ref={thread} keyboardShouldPersistTaps="handled" style={styles.thread} {...{ dataSet: { screenScroll: 'true' } }}
        contentContainerStyle={[styles.content, empty && (wide ? styles.greetingWide : styles.greeting)]}>
        {empty && <View style={styles.hello}>
          <SvgIcon shape={iconShapes.sparkles} size={40} color={colors.primary} />
          <Text variant="headlineMedium" accessibilityRole="header" aria-level={1} style={styles.centred}>{t("Cosa hai speso?")}</Text>
        </View>}
        {history.map((line, i) => bubble(line, String(i)))}
        {!!rows.length && <Text variant="titleMedium" role="status">{t("Controlla le voci ({p0})", { p0: rows.length })}</Text>}
        {rows.map((row, i) => <RowCard key={row.id} index={i} row={row} choices={choices} ctx={ctx} disabled={busy}
          remove={() => { setError(''); setRows(old => old.filter(r => r.id !== row.id)); }}
          update={patch => { setError(''); setRows(old => old.map(r => r.id === row.id ? { ...r, ...patch } : r)); }} />)}
        {!!rows.length && !valid && <Text role="status">{t("Completa le voci segnalate con Modifica.")}</Text>}
        {!!rows.length && !ready && <Text>{t("Le modifiche richiedono la connessione e dati sincronizzati.")}</Text>}
        {!!pending && bubble(pending, 'pending')}
        {sending && ai.settings.provider !== 'none' && <View role="status" style={styles.working}>
          <ActivityIndicator size={20} />
          <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{t("Analisi con {p0} in corso…", { p0: aiProviderLabels[ai.settings.provider] })}</Text>
        </View>}
        {consent && <View style={[styles.card, glassSurface(colors)]}>
          <Text>{t("Invio a {p0} il messaggio e le bozze aperte per interpretare le correzioni. Non invio audio né lo storico.", { p0: ai.destination })}</Text>
          <SwitchRow label={t("Suggerisci categorie")} supporting={t("Condividi i nomi delle categorie anche per le scansioni.")}
            value={!!ai.settings.shareCategories} disabled={busy}
            onChange={shareCategories => ai.change({ shareCategories, consent: '', textConsent: '', pdfConsent: '' })} />
          {!!extra && <Text>{t("Includi anche i nomi di: {p0}.", { p0: extra })}</Text>}
          <Text variant="bodySmall">{t("Il servizio applica le sue condizioni. Puoi revocare il consenso in Lista scansioni & AI.")}</Text>
          <View style={styles.consent}>
            <CancelButton onPress={() => setAsking(false)}>{t("Annulla")}</CancelButton>
            <ConfirmButton disabled={busy || !input.trim()} onPress={() => void send(true)}>{t("Acconsento e invio")}</ConfirmButton>
          </View>
        </View>}
        {!!failure && <Text role="alert" style={[{ color: colors.error }, empty && styles.centred]}>{t(failure)}</Text>}
      </ScrollView>
      <View style={styles.dock}>
        {!!rows.length && <ConfirmButton style={styles.save} disabled={!ready || !valid || busy || !!input.trim()} loading={saving} onPress={() => void save()}>
          {t("Registra tutto ({p0})", { p0: rows.length })}
        </ConfirmButton>}
        <View style={[styles.box, glassSurface(colors), focused && { borderColor: colors.primary }]}>
          <TextField plain label={rows.length ? t("Aggiungi o correggi") : t("Descrivi le spese")} lines={1} maxLength={4000}
            value={input} onChangeText={setInput} disabled={busy} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
            onKeyPress={event => {
              // With a physical keyboard Enter sends and Shift+Enter starts a new line, as in every chat.
              const key = event.nativeEvent as unknown as KeyboardEvent;
              if (!pointerFine || key.key !== 'Enter' || key.shiftKey || key.isComposing) return;
              event.preventDefault();
              void send();
            }} />
          <View style={styles.tools}>
            <BoxAction icon={iconShapes.camera} label={t("Scansiona acquisto")} disabled={busy} onPress={onScan} />
            <View style={styles.grow} />
            {dictation && <BoxAction icon={listening ? iconShapes.close : iconShapes.mic} label={listening ? t("In ascolto… Annulla") : t("Detta")} filled={listening}
              disabled={saving || sending} onPress={dictation.toggle} />}
            {!listening && <BoxAction icon={iconShapes.send} label={t("Invia")} filled disabled={busy || !!problem || !input.trim()} onPress={() => void send()} />}
          </View>
        </View>
        <Text variant="bodySmall" role="status" style={[styles.centred, { color: colors.onSurfaceVariant }]}>
          {listening ? t("In ascolto…") : dictation ? t("Il dispositivo o il browser può elaborare la voce online. Controlla il testo prima di inviarlo.")
            : t("Dettatura non disponibile. Puoi usare il microfono della tastiera.")}</Text>
      </View>
      {/* Under the box while the chat is empty: it holds the greeting and the box in the middle. */}
      <View style={wide && empty && styles.grow} />
    </Dialog.ScrollArea>
  </Dialog></Portal>;
}

// The conversation does not stretch across a desktop panel.
const chatWidth = 760;

const styles = StyleSheet.create({
  chat: { paddingHorizontal: 0, marginBottom: 0, minHeight: 0 },
  thread: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minHeight: 0 },
  content: { flexGrow: 1, width: '100%', maxWidth: chatWidth, alignSelf: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: spacing.md },
  greeting: { justifyContent: 'center' },
  greetingWide: { justifyContent: 'flex-end', paddingBottom: spacing.xl },
  hello: { alignItems: 'center', gap: spacing.md },
  centred: { textAlign: 'center' },
  working: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  consent: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: spacing.md },
  dock: { width: '100%', maxWidth: chatWidth, alignSelf: 'center', paddingHorizontal: spacing.lg, paddingBottom: spacing.md, gap: spacing.sm },
  save: { alignSelf: 'stretch' },
  box: { borderRadius: radius.group, padding: spacing.xs },
  tools: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  action: { width: layout.minTouch, height: layout.minTouch, alignItems: 'center', justifyContent: 'center' },
  grow: { flexGrow: 1, flexBasis: 0 },
  card: { borderRadius: radius.group, padding: spacing.md, gap: spacing.sm },
  bubble: { alignSelf: 'flex-end', maxWidth: '92%', borderRadius: radius.group, padding: spacing.md },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
});
