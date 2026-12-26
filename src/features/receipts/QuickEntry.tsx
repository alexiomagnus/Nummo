import { useDictation } from './useDictation';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { ActivityIndicator, Portal, Text, useTheme } from 'react-native-paper';
import { AppDialog as Dialog } from '../../components/AppDialog';
import { Button, CancelButton, ConfirmButton } from '../../components/Button';
import { SelectField } from '../../components/SelectField';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { ToggleRow } from '../../components/ActionList';
import { TextField } from '../../components/TextField';
import { useSnackbar } from '../../components/SnackbarHost';
import { aiChatData, chatPolicy, expiredAiChats, type AiChat } from '../../domain/aiChat';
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
import { ChatHistory, RegisteredEntries, type SavedEntries } from './ChatHistory';
import { ChatIntro } from './ChatIntro';
import { useChats } from './useChats';

type Props = {
  categories: readonly Category[];
  choices: readonly FundChoice[];
  defaultFundId?: string;
  defaultCategoryId: string;
  groups: readonly SharedGroup[];
  backend: DataStore;
  saved: SavedEntries;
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
export function QuickEntry({ categories, choices, groups, defaultFundId, defaultCategoryId, backend, saved, ready, onScan, onPending, onClose }: Props) {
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
  // The chat is kept in the archive (aiChat.ts): a moment after each change, when the app goes to the background and on closing. Without
  // the archive's answer (Rules not published yet, no saved copy) it lives in memory as before, and closing asks.
  const store = useChats(backend);
  const keep = ai.settings.keepChats;
  const [chatId, setChatId] = useState<string>(() => crypto.randomUUID());
  // The registered chat being read, in place of the one being written.
  const [reading, setReading] = useState<AiChat | null>(null);
  const [browsing, setBrowsing] = useState(false);
  const dirty = useRef(false);
  const savedId = useRef('');
  const exists = savedId.current === chatId || store.chats.some((chat) => chat.id === chatId);
  const kept = store.ready && (keep || exists);
  const flush = () => {
    if (!dirty.current || !kept || savingRef.current) return;
    dirty.current = false;
    if (!rows.length) { if (exists) { savedId.current = ''; store.remove([chatId]); } return; }
    try { backend.saveChat(chatId, aiChatData(history, rows, false), exists); savedId.current = chatId; }
    catch (reason) { setError(message(reason)); }
  };
  const flushRef = useRef(flush);
  flushRef.current = flush;
  useEffect(() => {
    if (!dirty.current || !kept) return undefined;
    const timer = setTimeout(() => flushRef.current(), saveDelay);
    return () => clearTimeout(timer);
  }, [rows, history, kept]);
  useEffect(() => {
    const hidden = () => { if (document.visibilityState === 'hidden') flushRef.current(); };
    document.addEventListener('visibilitychange', hidden);
    return () => { document.removeEventListener('visibilitychange', hidden); flushRef.current(); };
  }, []);
  // Shows a chat, or an empty one; what was open is saved first, unless it is being deleted.
  const show = (chat: AiChat | null, save = true) => {
    if (save) flush();
    dirty.current = false;
    resumed.current = true;
    setError(''); setAsking(false);
    setReading(chat?.registered ? chat : null);
    const draft = chat && !chat.registered ? chat : null;
    savedId.current = draft?.id ?? '';
    setChatId(draft?.id ?? crypto.randomUUID());
    setRows(draft ? [...draft.rows] : []);
    setHistory(draft ? [...draft.messages] : []);
  };
  // Opening "AI" goes back to the latest draft, once, unless something was already started.
  const resumed = useRef(false);
  useEffect(() => {
    if (resumed.current || !store.ready || !keep) return;
    if (input || rows.length || history.length || sendingRef.current) { resumed.current = true; return; }
    const draft = store.chats.find((chat) => !chat.registered);
    if (draft) show(draft);
    else if (!store.fromCache) resumed.current = true;
  }, [store.ready, store.fromCache, store.chats, input]);
  const removeChats = (ids: string[]) => {
    store.remove(ids);
    if (ids.includes(chatId) || (reading && ids.includes(reading.id))) show(null, false);
  };
  const [listening, setListening] = useState(false);
  const busy = saving || sending || listening;
  const problem = aiSetupProblem(ai.settings) || (!ai.apiKey.trim() ? 'Inserisci la chiave API.' : '');
  const permission = textPermission(ai.settings);
  const ask = ai.settings.textConsent !== permission;
  const names = [ai.settings.shareCategories && t("Categorie"), ai.settings.shareFunds && t("Fondi"), ai.settings.shareGroups && t("Gruppi")].filter(Boolean).join(', ');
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
      dirty.current = true;
      setHistory(old => [...old.slice(1 - chatPolicy.maxMessages), text]);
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
      await backend.createQuickBatch(batch, kept ? { id: chatId, data: aiChatData(history, rows, true) } : undefined);
      dirty.current = false;
      // Older registered chats over the limit go with this one's arrival.
      if (kept) store.remove(expiredAiChats(store.chats, chatId));
      notify(t("Voci registrate: {p0}", { p0: rows.length }));
      onClose();
    } catch (reason) { setError(message(reason)); }
    finally { savingRef.current = false; setSaving(false); flushRef.current(); }
  };
  const valid = rows.every(row => typeof prepareQuickWrite(row, ctx) !== 'string');
  const dictation = useDictation({ busy: saving || sending, listening, setListening, error: setError,
    append: text => {
      const next = input ? input.trimEnd() + ' ' + text : text;
      if (next.length > 4000) setError('Testo troppo lungo. Detta una frase più breve.');
      else setInput(next);
    } });
  const unsaved = !!input.trim() || !!pending || (!!rows.length && !kept);
  const holding = unsaved || !!rows.length;
  useEffect(() => { onPending?.(holding); }, [holding]);
  // Before the first chat, what this AI is for.
  const intro = !ai.settings.introSeen;
  const start = () => ai.change({ introSeen: true });
  const consent = !intro && asking && ask && !problem;
  const failure = problem || error;
  const empty = !reading && !history.length && !rows.length && !pending && !consent;
  // What arrives last is at the end of the conversation.
  useEffect(() => { if (!empty) thread.current?.scrollToEnd({ animated: true }); }, [history.length, pending, consent, failure, reading]);
  const bubble = (line: string, key: string) => <View key={key} style={[styles.bubble, { backgroundColor: colors.secondaryContainer }]}>
    <Text variant="bodyLarge" style={{ color: colors.onSecondaryContainer }}>{line}</Text>
  </View>;
  const headerActions = !intro && (store.ready || store.error) && (keep || store.chats.length > 0) ? <>
    <BoxAction icon={iconShapes.clock} label={t("Storico delle chat")} disabled={busy} onPress={() => { flush(); setBrowsing(true); }} />
    {kept && <BoxAction icon={iconShapes.plus} label={t("Nuova chat")} disabled={busy || (empty && !reading)} onPress={() => show(null)} />}
  </> : undefined;
  return <Portal><Dialog visible label={t("AI")} focusTextEntry={pointerFine} headerActions={headerActions} unsaved={unsaved} dismissable={!saving} onDismiss={() => { if (!savingRef.current) onClose(); }}>
    <Dialog.ScrollArea style={styles.chat}>
      <ScrollView ref={thread} keyboardShouldPersistTaps="handled" style={styles.thread} {...{ dataSet: { screenScroll: 'true' } }}
        contentContainerStyle={[styles.content, intro && wide && styles.introWide, !intro && empty && (wide ? styles.greetingWide : styles.greeting), consent && styles.atEnd]}>
        {intro ? <ChatIntro pdf={ai.settings.provider !== 'groq'} onStart={wide ? start : undefined} /> : <>
        {empty && <View style={styles.hello}>
          <SvgIcon shape={iconShapes.sparkles} size={40} color={colors.primary} />
          <Text variant="headlineMedium" accessibilityRole="header" aria-level={1} style={styles.centred}>{t("Cosa hai speso?")}</Text>
        </View>}
        {(reading?.messages ?? history).map((line, i) => bubble(line, String(i)))}
        {reading && <RegisteredEntries chat={reading} categories={categories} saved={saved} />}
        {!!rows.length && <Text variant="titleMedium" role="status">{t("Controlla le voci ({p0})", { p0: rows.length })}</Text>}
        {rows.map((row, i) => <RowCard key={row.id} index={i} row={row} choices={choices} ctx={ctx} disabled={busy}
          remove={() => { setError(''); dirty.current = true; setRows(old => old.filter(r => r.id !== row.id)); }}
          update={patch => { setError(''); dirty.current = true; setRows(old => old.map(r => r.id === row.id ? { ...r, ...patch } : r)); }} />)}
        {!!rows.length && !valid && <Text role="status">{t("Completa le voci segnalate con Modifica.")}</Text>}
        {!!rows.length && !ready && <Text>{t("Le modifiche richiedono la connessione e dati sincronizzati.")}</Text>}
        {!!pending && bubble(pending, 'pending')}
        {sending && ai.settings.provider !== 'none' && <View role="status" style={styles.working}>
          <ActivityIndicator size={20} />
          <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{t("Analisi con {p0} in corso…", { p0: aiProviderLabels[ai.settings.provider] })}</Text>
        </View>}
        {consent && ai.settings.provider !== 'none' && <View role="region" aria-label={t("Consenso all’invio")} style={[styles.card, styles.consentCard, glassSurface(colors)]}>
          <View style={styles.consentText}>
            <Text variant="titleLarge" accessibilityRole="header" aria-level={2}>{t("Inviare il messaggio a {p0}?", { p0: aiProviderLabels[ai.settings.provider] })}</Text>
            <Text variant="bodyLarge">{t("Nummo invia quello che hai scritto e le voci ancora da registrare. L’audio e le altre chat non vengono inviati.")}</Text>
          </View>
          {/* One switch for the three kinds of names: each one apart is in AI & Lista scansioni. */}
          <ToggleRow icon={iconShapes.tag} title={t("Includi i nomi")} value={!!names} disabled={busy}
            subtitle={names ? t("{p0}: servono a compilare le voci.", { p0: names }) : t("Categorie, fondi e gruppi li scegli tu.")}
            onChange={(on) => ai.change({ shareCategories: on, shareFunds: on, shareGroups: on, consent: '', textConsent: '', pdfConsent: '' })} />
          <View style={styles.consentText}>
            <Text variant="bodySmall" style={{ color: colors.onSurfaceVariant }}>{t("Valgono le condizioni del servizio. Puoi revocare il consenso in AI & Lista scansioni.")}</Text>
            <View style={[styles.consent, wide && styles.consentWide]}>
              <ConfirmButton style={wide && styles.grow} disabled={busy || !input.trim()} onPress={() => void send(true)}>{t("Acconsento e invio")}</ConfirmButton>
              <CancelButton style={wide && styles.grow} onPress={() => setAsking(false)}>{t("Annulla")}</CancelButton>
            </View>
          </View>
        </View>}
        {!!failure && <Text role="alert" style={[{ color: colors.error }, empty && styles.centred]}>{t(failure)}</Text>}
        </>}
      </ScrollView>
      {intro ? !wide && <View style={[styles.dock, styles.introDock]}><ConfirmButton style={styles.save} onPress={start}>{t("Inizia")}</ConfirmButton></View> : reading ? <View style={styles.dock}><Text variant="bodySmall" style={[styles.centred, { color: colors.onSurfaceVariant }]}>{t("Chat registrata. Per aggiungere spese aprine una nuova.")}</Text></View> : <View style={styles.dock}>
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
          {listening ? t("In ascolto…") : dictation ? t("L’AI può commettere errori.")
            : t("Dettatura non disponibile. Puoi usare il microfono della tastiera.")}</Text>
        {!!store.error && keep && <Text variant="bodySmall" role="alert" style={[styles.centred, { color: colors.error }]}>
          {store.ready ? t(store.error) : t("Storico non disponibile: questa chat resta solo fino alla chiusura.")}</Text>}
      </View>}
      {/* Under the box while the chat is empty: it holds the greeting and the box in the middle. */}
      <View style={wide && !intro && empty && styles.grow} />
    </Dialog.ScrollArea>
    {browsing && <ChatHistory remote={store} onOpen={(chat) => { setBrowsing(false); show(chat); }} onRemove={removeChats} onClose={() => setBrowsing(false)} />}
  </Dialog></Portal>;
}

// The conversation does not stretch across a desktop panel.
const chatWidth = 760;
// The pause after a change before the chat is saved: typing in an entry is one write.
const saveDelay = 1000;

const styles = StyleSheet.create({
  chat: { paddingHorizontal: 0, marginBottom: 0, minHeight: 0 },
  thread: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minHeight: 0 },
  content: { flexGrow: 1, width: '100%', maxWidth: chatWidth, alignSelf: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: spacing.md },
  greeting: { justifyContent: 'center' },
  greetingWide: { justifyContent: 'flex-end', paddingBottom: spacing.xl },
  hello: { alignItems: 'center', gap: spacing.md },
  centred: { textAlign: 'center' },
  working: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  // Near the box it speaks about.
  atEnd: { justifyContent: 'flex-end' },
  consentCard: { padding: 0, paddingVertical: spacing.lg },
  consentText: { paddingHorizontal: spacing.lg, gap: spacing.md },
  consent: { gap: spacing.md },
  consentWide: { flexDirection: 'row-reverse' },
  dock: { width: '100%', maxWidth: chatWidth, alignSelf: 'center', paddingHorizontal: spacing.lg, paddingBottom: spacing.md, gap: spacing.sm },
  save: { alignSelf: 'stretch' },
  introWide: { maxWidth: 960 },
  introDock: { paddingTop: spacing.md },
  box: { borderRadius: radius.group, padding: spacing.xs },
  tools: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  action: { width: layout.minTouch, height: layout.minTouch, alignItems: 'center', justifyContent: 'center' },
  grow: { flexGrow: 1, flexBasis: 0 },
  card: { borderRadius: radius.group, padding: spacing.md, gap: spacing.sm },
  bubble: { alignSelf: 'flex-end', maxWidth: '92%', borderRadius: radius.group, padding: spacing.md },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
});
