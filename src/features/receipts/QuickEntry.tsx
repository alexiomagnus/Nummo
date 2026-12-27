import { useDictation } from './useDictation';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentRef, type RefObject } from 'react';
import { StyleSheet, View } from 'react-native';
import { ActivityIndicator, Text, useTheme } from 'react-native-paper';
import { Portal } from '../../components/Portal';
import { AppDialog as Dialog } from '../../components/AppDialog';
import { Button, ConfirmButton } from '../../components/Button';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { ListGroup, PlainRow, RowBody, ToggleRow } from '../../components/ActionList';
import { TextField } from '../../components/TextField';
import { useSnackbar } from '../../components/SnackbarHost';
import { aiChatData, chatPolicy, chatToResume, expiredAiChats, type AiChat } from '../../domain/aiChat';
import type { Category } from '../../domain/category';
import { civilToday } from '../../domain/policy';
import type { RankedMerchant } from '../../domain/merchant';
import { mergeQuickRows, prepareQuickWrite, quickPrompt, quickRowFromScan, readQuickReply, settledText, withOnlyGroup, type QuickContext, type QuickRow, type QuickWrite } from '../../domain/quickAi';
import type { ReceiptField, ReceiptProposal } from '../../domain/receipt';
import { aiErrors, aiProviderLabels, aiSetupProblem, textPermission } from '../../domain/receiptAi';
import type { SharedGroup } from '../../domain/sharedExpense';
import type { Trip } from '../../domain/trip';
import { ArchiveCurrency, useI18n } from '../../i18n/I18nProvider';
import type { DataStore } from '../../services/dataStore';
import { analyzeReceipt, isAbort } from '../../services/receiptAi';
import { glassSurface } from '../../theme/theme';
import { layout, radius, spacing } from '../../theme/tokens';
import { useSizeClass } from '../../theme/useSizeClass';
import { message } from '../expenses/useRemoteExpenses';
import type { FundChoice } from '../funds/FundField';
import { useReceiptAi } from './aiSettings';
import { ChatHistory, DeleteChat } from './ChatHistory';
import { ChatIntro } from './ChatIntro';
import { EntryCard, EntryOutline } from './EntryCard';
import { RegisteredReceipt, type SavedEntries } from './RegisteredReceipt';
import { ScanReceiptDialog } from './ScanReceiptDialog';
import { useChats } from './useChats';
import { VoiceWave } from './VoiceWave';

// A text not sent yet, with the saved entries it was changing.
export type Written = Readonly<{ text: string; draftId: string | null }>;

type Props = {
  categories: readonly Category[];
  choices: readonly FundChoice[];
  defaultFundId?: string;
  defaultCategoryId: string;
  groups: readonly SharedGroup[];
  // The trip chosen in Nuova spesa: amounts are read in its currency. `trips`: to name the one of an older draft.
  trip?: Trip;
  trips: readonly Trip[];
  subscriptions: boolean;
  // Ranked by use: the suggestions of "Esercente".
  merchants: readonly RankedMerchant[];
  backend: DataStore;
  saved: SavedEntries;
  ready: boolean;
  // The AI is not set up: opens its settings. What was being written comes back as `written` when this page opens again.
  onSetup: (written: Written) => void;
  written?: Written | null;
  onClose: () => void;
};

// The microphone's buttons and the text take each other's place: the focus goes with them, to the text where there is a physical keyboard.
// A component of its own, inside the box: the portal of the screen draws its content after the effects of QuickEntry.
function VoiceFocus({ box, listening, typing }: { box: RefObject<ComponentRef<typeof View> | null>; listening: boolean; typing: boolean }): null {
  const before = useRef(false);
  useLayoutEffect(() => {
    if (listening === before.current) return;
    before.current = listening;
    const node = box.current as unknown as HTMLElement | null;
    if (!node || (document.activeElement && document.activeElement !== document.body)) return;
    const buttons = [...node.querySelectorAll<HTMLElement>('button, [role=button]')];
    (listening ? buttons.at(-1) : typing ? node.querySelector('textarea') : buttons[1])?.focus({ preventScroll: true });
  }, [box, listening, typing]);
  return null;
}

// A round action of the text box. `filled`: the one that matters now (stop listening).
function BoxAction({ icon, label, filled = false, small = false, disabled, onPress }: { icon: string; label: string; filled?: boolean; small?: boolean; disabled: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  const color = filled ? colors.onPrimary : colors.onSurfaceVariant;
  return <StateLayerPressable layerColor={color} radius={radius.pill} accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress}
    {...({ title: label } as object)} style={[styles.action, filled && !small && { backgroundColor: colors.primary }]}>
    {/* `small`: a smaller drawing in the same target. */}
    {small ? <View style={[styles.disc, filled && { backgroundColor: colors.primary }]}><SvgIcon shape={icon} size={20} color={color} /></View> : <SvgIcon shape={icon} size={24} color={color} />}
  </StateLayerPressable>;
}

// "AI" of Nuova spesa, laid out as a tool that fills in expenses and not as a chat (26 December, on request, chosen among four drawings):
// the text on top, which stays there, and under it the fields it fills, shown empty from the start. Changing the text and "Ricompila"
// reads all of it again and keeps what was corrected by hand (mergeQuickRows). The scan in the box adds an entry of its own, which no text changes.
export function QuickEntry({ categories, choices, groups, trip, trips, subscriptions, merchants, defaultFundId, defaultCategoryId, backend, saved, ready, onSetup, written, onClose }: Props) {
  const { t, locale, currency } = useI18n();
  const { colors } = useTheme();
  const ai = useReceiptAi();
  const notify = useSnackbar();
  const ctx = { categories, groups, merchants, funds: choices.map(c => c.fund), defaultFundId, defaultCategoryId, settings: ai.settings, currency, subscriptions, ...(trip ? { trip: { id: trip.id, currency: trip.currency, rate: trip.rate } } : {}) };
  const [entries, setRows] = useState<QuickRow[]>([]);
  // Also for a draft saved before, a type changed by hand and groups that load later.
  const rows = useMemo(() => entries.map((row) => withOnlyGroup(row, groups)), [entries, groups]);
  // The entries as the AI last read them: what differs in `rows` was changed by hand.
  const [read, setRead] = useState<QuickRow[]>([]);
  const [scanning, setScanning] = useState(false);
  // What a scan read but asks to check, by entry, until it is corrected.
  const [doubts, setDoubts] = useState<Readonly<Record<string, readonly ReceiptField[]>>>({});
  // The text those entries come from, and the one in the box. Empty while every entry was scanned.
  const [filled, setFilled] = useState('');
  const [input, setInput] = useState(written?.text ?? '');
  // The consent is asked at the first text, under it.
  const [asking, setAsking] = useState(false);
  const [focused, setFocused] = useState(false);
  const wide = useSizeClass() !== 'compact';
  const pointerFine = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches !== true;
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
  // The registered text being read, in place of the one being written.
  const [reading, setReading] = useState<AiChat | null>(null);
  const [browsing, setBrowsing] = useState(false);
  const [removing, setRemoving] = useState<AiChat | null>(null);
  const dirty = useRef(false);
  const savedId = useRef('');
  const exists = savedId.current === chatId || store.chats.some((chat) => chat.id === chatId);
  const kept = store.ready && (keep || exists);
  const flush = () => {
    if (!dirty.current || !kept || savingRef.current) return;
    dirty.current = false;
    if (!rows.length) { if (exists) { savedId.current = ''; store.remove([chatId]); } return; }
    try { backend.saveChat(chatId, aiChatData(filled ? [filled] : [], rows, false), exists); savedId.current = chatId; }
    catch (reason) { setError(message(reason)); }
  };
  const flushRef = useRef(flush);
  flushRef.current = flush;
  useEffect(() => {
    if (!dirty.current || !kept) return undefined;
    const timer = setTimeout(() => flushRef.current(), saveDelay);
    return () => clearTimeout(timer);
  }, [rows, filled, kept]);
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
    setError(''); setAsking(false); setDoubts({});
    setReading(chat?.registered ? chat : null);
    const draft = chat && !chat.registered ? chat : null;
    savedId.current = draft?.id ?? '';
    setChatId(draft?.id ?? crypto.randomUUID());
    const text = draft ? textOf(draft) : '';
    setRows(draft ? [...draft.rows] : []);
    setRead(draft ? fromText(draft.rows) : []);
    setFilled(text);
    setInput(text);
  };
  // Opening "AI" goes back to the latest draft, once, unless something was already started.
  const resumed = useRef(false);
  // The draft opened from this device's copy, until the server answers.
  const unconfirmed = useRef('');
  useEffect(() => {
    if (resumed.current || !store.ready || !keep) return;
    const back = written?.text === input ? written : null;
    if ((input && !back?.draftId) || rows.length || sendingRef.current) { resumed.current = true; return; }
    const draft = back ? store.chats.find((chat) => chat.id === back.draftId && !chat.registered) : chatToResume(store.chats);
    if (draft) { show(draft); if (back) setInput(back.text); else if (store.fromCache) unconfirmed.current = draft.id; }
    else if (!store.fromCache) resumed.current = true;
  }, [store.ready, store.fromCache, store.chats, input]);
  // A registration reaches the copy only with the server's answer: a draft opened from it may be over, or older than another text. If it is
  // still untouched it leaves its place.
  useEffect(() => {
    if (!unconfirmed.current || !store.ready || store.fromCache) return;
    const opened = unconfirmed.current;
    unconfirmed.current = '';
    const draft = chatToResume(store.chats);
    if (opened !== chatId || opened === draft?.id || dirty.current || input !== filled || sendingRef.current || savingRef.current) return;
    show(draft, false);
  }, [store.ready, store.fromCache, store.chats]);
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
  const text = input.trim();
  // Written after the entries were read: they no longer say the same.
  const changed = rows.length > 0 && text !== filled;
  const fill = async (agreed = false) => {
    if (!text || (rows.length > 0 && !changed) || problem || listening || sendingRef.current || savingRef.current) return;
    if (ask && !agreed) {
      // The keyboard would cover what is being asked.
      (document.activeElement as HTMLElement | null)?.blur();
      setAsking(true);
      return;
    }
    if (ask) ai.change({ textConsent: permission });
    setAsking(false);
    // On phones the keyboard gives its room to the entries.
    if (!pointerFine) (document.activeElement as HTMLElement | null)?.blur();
    const controller = new AbortController();
    sendingRef.current = controller;
    setSending(true);
    setError('');
    const today = civilToday();
    try {
      const written = fromText(rows);
      const previous = written.length ? filled : '';
      const raw = await analyzeReceipt(ai.settings, ai.apiKey, null, quickPrompt(text, previous, ctx, today, locale === 'it-IT' ? 'Italian' : 'English'), controller.signal);
      if (controller.signal.aborted) return;
      const reply = readQuickReply(raw, previous, ctx, today);
      const merged = mergeQuickRows(reply.rows, read, written);
      const scanned = rows.filter((row) => row.scan);
      if (merged.rows.length + scanned.length > chatPolicy.maxRows) throw new Error(tooMany);
      // One text, also when only what to change was written.
      const whole = settledText(text, previous, reply.text, reply.rows);
      setRead(merged.read);
      setRows([...merged.rows, ...scanned]);
      setFilled(whole);
      setInput(whole);
      dirty.current = true;
    } catch (reason) {
      if (!isAbort(reason)) setError(reason instanceof Error ? reason.message : aiErrors.empty);
    } finally { sendingRef.current = null; setSending(false); }
  };
  const save = async () => {
    if (!ready || !rows.length || sendingRef.current || savingRef.current || changed) return;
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
      await backend.createQuickBatch(batch, kept ? { id: chatId, data: aiChatData(filled ? [filled] : [], rows, true) } : undefined);
      dirty.current = false;
      // Older registered chats over the limit go with this one's arrival.
      if (kept) store.remove(expiredAiChats(store.chats, chatId));
      notify(t("Voci registrate: {p0}", { p0: rows.length }));
      onClose();
    } catch (reason) { setError(message(reason)); }
    finally { savingRef.current = false; setSaving(false); flushRef.current(); }
  };
  const removeRow = (id: string) => { setError(''); dirty.current = true; setRows(old => old.filter(r => r.id !== id)); if (rows.length === 1) { setRead([]); setFilled(''); } };
  const addScan = (proposal: ReceiptProposal) => {
    if (ai.settings.provider === 'none') return;
    const row = quickRowFromScan(proposal, ai.settings.provider, ctx, locale === 'it-IT' ? ',' : '.');
    setError(''); setAsking(false);
    dirty.current = true;
    setDoubts((old) => ({ ...old, [row.id]: (['amount', 'date', 'merchant'] as const).filter((field) => proposal.status[field] === 'uncertain' && !(field === 'amount' && row.foreign)) }));
    setRows((old) => [...old, row]);
  };
  const valid = rows.every(row => typeof prepareQuickWrite(row, ctx) !== 'string');
  const dictation = useDictation({ busy: saving || sending, listening, setListening, error: setError,
    append: text => {
      const next = input ? input.trimEnd() + ' ' + text : text;
      // A long dictation is never lost whole.
      if (next.length > chatPolicy.maxMessageLength) setError('Testo troppo lungo: l’ultima parte è stata tagliata.');
      setInput(next.slice(0, chatPolicy.maxMessageLength));
    } });
  const box = useRef<ComponentRef<typeof View>>(null);
  // Back and Escape close the microphone first, without asking about the text.
  const unsaved = !listening && ((rows.length ? changed || !kept : !!text) || sending);
  // The first time, what this AI is for.
  const intro = !ai.settings.introSeen;
  const start = () => ai.change({ introSeen: true });
  const consent = !intro && asking && ask && !problem;
  const empty = !reading && !rows.length;
  const saveButton = (label: string) => <ConfirmButton style={styles.fill} disabled={!ready || !valid || busy || changed} loading={saving}
    onPress={() => void save()}>{label}</ConfirmButton>;
  // What is on the screen, once it is in the archive.
  const shown = reading ?? store.chats.find((chat) => chat.id === chatId) ?? null;
  const headerActions = !intro && (store.ready || store.error) && (keep || store.chats.length > 0) ? <>
    {shown && <BoxAction icon={iconShapes.trash} label={t("Elimina testo e voci")} disabled={busy} onPress={() => setRemoving(shown)} />}
    <BoxAction icon={iconShapes.clock} label={t("Storico dell’AI")} disabled={busy} onPress={() => { flush(); setBrowsing(true); }} />
    {kept && !reading && <BoxAction icon={iconShapes.plus} label={t("Nuovo testo")} disabled={busy || (empty && !text)} onPress={() => show(null)} />}
  </> : undefined;
  return <Portal><Dialog visible fastScroll={false} focusTextEntry={pointerFine && !intro} headerActions={headerActions} unsaved={unsaved} dismissable={!saving} onDismiss={() => { if (listening) dictation?.cancel(); else if (!savingRef.current) onClose(); }}>
    {/* A registered text has its own "Nuovo testo" at the foot. Beside three buttons a phone has room for one word. */}
    <Dialog.Title>{reading ? t("Registrato") : wide ? t("Compila con AI") : t("Compila")}</Dialog.Title>
    <Dialog.Content style={[styles.content, intro && wide && styles.introWide]}>
      {intro ? <>
        <ChatIntro pdf={ai.settings.provider !== 'groq'} onStart={wide ? start : undefined} />
        {!wide && <ConfirmButton style={styles.save} onPress={start}>{t("Inizia")}</ConfirmButton>}
      </> : reading ? <>
        <RegisteredReceipt chat={reading} text={textOf(reading)} categories={categories} saved={saved} />
        <Button mode="contained-tonal" buttonColor={colors.surfaceVariant} textColor={colors.onSurfaceVariant} style={[styles.pill, wide ? styles.again : styles.foot]}
          icon={({ size, color }) => <SvgIcon shape={iconShapes.plus} size={size} color={color} />} onPress={() => show(null)}>{t("Nuovo testo")}</Button>
      </> : <>
        <View style={styles.writing}>
          <View ref={box} style={[styles.box, glassSurface(colors), { borderWidth: 2, borderColor: focused || listening ? colors.primary : colors.outline }]}>
            <VoiceFocus box={box} listening={listening} typing={pointerFine} />
            <Text aria-hidden variant="bodyMedium" style={[styles.boxLabel, { color: colors.onSurfaceVariant }]}>{t("Descrivi le spese")}</Text>
            {listening && dictation?.stop ? <Text variant="bodyLarge" style={[styles.boxText, styles.heard]}>
              {input.trimEnd()}{!!input.trim() && !!dictation.heard && ' '}<Text variant="bodyLarge" style={{ color: colors.primary }}>{dictation.heard}</Text>
              {!input.trim() && !dictation.heard && <Text variant="bodyLarge" style={{ color: colors.onSurfaceVariant }}>{t("Parla ora")}</Text>}
            </Text> : <TextField plain textStyle={styles.boxText} label={t("Descrivi le spese")} example={t("Es. Amazon Prime 10 € al mese")} lines={1} maxLength={chatPolicy.maxMessageLength}
              value={input} onChangeText={next => { setInput(next); setAsking(false); }} disabled={busy} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
              onKeyPress={event => {
                // With a physical keyboard Enter fills in and Shift+Enter starts a new line.
                const key = event.nativeEvent as unknown as KeyboardEvent;
                if (!pointerFine || key.key !== 'Enter' || key.shiftKey || key.isComposing) return;
                event.preventDefault();
                void fill();
              }} />}
            {listening && dictation?.stop ? <View style={[styles.tools, styles.voice]}>
              <BoxAction icon={iconShapes.close} label={t("Annulla la dettatura")} disabled={false} onPress={dictation.cancel} />
              <VoiceWave level={dictation.level} />
              <ConfirmButton style={styles.pill} loading={dictation.ending} disabled={dictation.ending} onPress={dictation.stop}
                icon={({ size, color }) => <SvgIcon shape={iconShapes.check} size={size} color={color} />}>{t("Fine")}</ConfirmButton>
            </View> : <View style={styles.tools}>
              <BoxAction small icon={iconShapes.scan} label={t("Scansiona acquisto")} disabled={busy} onPress={() => { if (rows.length < chatPolicy.maxRows) setScanning(true); else setError(tooMany); }} />
              {dictation && <BoxAction small icon={listening ? iconShapes.close : iconShapes.mic} label={listening ? t("In ascolto… Annulla") : t("Detta")} filled={listening}
                disabled={saving || sending} onPress={listening ? dictation.cancel : dictation.start} />}
              <View style={styles.grow} />
              <ConfirmButton style={styles.pill} loading={sending} disabled={busy || !!problem || consent || !text || (rows.length > 0 && !changed)} onPress={() => void fill()}>
                {filled ? t("Ricompila") : t("Compila")}</ConfirmButton>
            </View>}
          </View>
          <Text variant="bodySmall" role="status" style={[styles.centred, { color: colors.onSurfaceVariant }]}>
            {listening ? dictation?.stop ? t("In ascolto: premi Fine quando hai finito.") : t("In ascolto…") : sending && ai.settings.provider !== 'none' ? t("Analisi con {p0} in corso…", { p0: aiProviderLabels[ai.settings.provider] })
              : dictation ? t("L’AI può commettere errori.") : t("Dettatura non disponibile. Puoi usare il microfono della tastiera.")}</Text>
          {!!problem && <StateLayerPressable layerColor={colors.primary} radius={radius.pill} accessibilityRole="link" style={styles.setup}
            onPress={() => onSetup({ text: input, draftId: rows.length ? chatId : null })}>
            <Text style={[styles.centred, styles.link, { color: colors.primary }]}>{t(problem)}</Text>
          </StateLayerPressable>}
          {!!error && <Text role="alert" style={[styles.centred, { color: colors.error }]}>{t(error)}</Text>}
          {!!store.error && keep && <Text variant="bodySmall" role="alert" style={[styles.centred, { color: colors.error }]}>
            {store.ready ? t(store.error) : t("Storico non disponibile: testo e voci restano solo fino alla chiusura.")}</Text>}
        </View>
        {/* The consent takes the place of the fields: nothing leaves before it (26 December, on request, chosen among six drawings). */}
        {consent && ai.settings.provider !== 'none' ? (
          <View role="region" aria-label={t("Consenso all’invio")} style={styles.consent}>
            <ListGroup>
              <RowBody>
                <View style={styles.consentHead}>
                  <View style={[styles.tile, { backgroundColor: colors.primaryContainer }]}><SvgIcon shape={iconShapes.sparkles} size={24} color={colors.onPrimaryContainer} /></View>
                  <View style={styles.consentText}>
                    <Text variant="titleMedium" accessibilityRole="header" aria-level={2} style={styles.strong}>{t("Inviare il testo a {p0}?", { p0: aiProviderLabels[ai.settings.provider] })}</Text>
                    <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{t("Il consenso vale finché non cambi servizio o nomi inclusi.")}</Text>
                  </View>
                </View>
              </RowBody>
              <PlainRow icon={iconShapes.receipt} title={t("Il testo che hai scritto")} trailing={<Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{t("Inviati")}</Text>} />
              {/* One switch for the three kinds of names: each one apart is in Scansioni & AI. */}
              <ToggleRow icon={iconShapes.tag} title={t("Includi i nomi")} value={!!names} disabled={busy}
                subtitle={names ? t("{p0}: servono a compilare le voci.", { p0: names }) : t("Categorie, fondi e gruppi li scegli tu.")}
                onChange={(on) => ai.change({ shareCategories: on, shareFunds: on, shareGroups: on, consent: '', textConsent: '', pdfConsent: '' })} />
              <PlainRow icon={iconShapes.lock} title={t("Audio e storico")} trailing={<Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{t("Mai inviati")}</Text>} />
            </ListGroup>
            <View style={styles.pair}>
              <Button mode="contained-tonal" buttonColor={colors.surfaceVariant} textColor={colors.onSurfaceVariant} style={styles.pill} onPress={() => setAsking(false)}>{t("Annulla")}</Button>
              <ConfirmButton style={styles.grow} disabled={busy || !input.trim()} onPress={() => void fill(true)}>{t("Acconsento e invio")}</ConfirmButton>
            </View>
            <Text variant="bodySmall" style={{ color: colors.onSurfaceVariant }}>{t("Valgono le condizioni del servizio. Puoi revocare il consenso in Scansioni & AI.")}</Text>
          </View>
        ) : empty ? <View style={styles.entries}>
          <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{t("Scrivi o scansiona: questi campi si compilano da soli.")}</Text>
          <ArchiveCurrency currency={trip?.currency ?? currency}><EntryOutline fund={choices.length > 0} /></ArchiveCurrency>
        </View> : <View style={styles.entries}>
          {changed && !sending ? <View style={styles.stale}>
            <Text role="status" style={styles.grow}>{filled ? t("Il testo è cambiato: premi Ricompila per aggiornare le voci.") : t("Premi Compila per aggiungere le voci del testo.")}</Text>
            <Button mode="text" disabled={busy} onPress={() => setInput(filled)}>{filled ? t("Ripristina il testo") : t("Svuota")}</Button>
          </View> : <Text variant="bodyMedium" role="status" style={{ color: colors.onSurfaceVariant }}>
            {rows.length > 1 ? t("Controlla le voci ({p0})", { p0: rows.length }) : t("Controlla e tocca per correggere.")}</Text>}
          {rows.map((row) => <ArchiveCurrency key={row.id} currency={row.trip?.currency ?? currency}><EntryCard home={currency} tripName={trips.find((item) => item.id === row.trip?.id)?.name} single={rows.length === 1} row={row} choices={choices} merchants={merchants} doubts={doubts[row.id]} ctx={ctx} disabled={busy} remove={() => removeRow(row.id)}
            update={patch => { setError(''); dirty.current = true; setDoubts(old => old[row.id]?.some(field => field in patch) ? { ...old, [row.id]: old[row.id]!.filter(field => !(field in patch)) } : old); setRows(old => old.map(r => r.id === row.id ? { ...r, ...patch } : r)); }} /></ArchiveCurrency>)}
          {rows.length > 1 && !valid && <Text role="status">{t("Completa le voci segnalate.")}</Text>}
          {!ready && <Text>{t("Le modifiche richiedono la connessione e dati sincronizzati.")}</Text>}
        </View>}
        {/* At the foot of the screen on phones, right under the entries from medium. */}
        {rows.length > 0 && !consent && <View style={[styles.pair, !wide && styles.foot]}>
          {rows.length === 1 && <StateLayerPressable layerColor={colors.onSurfaceVariant} radius={radius.pill} accessibilityRole="button" accessibilityLabel={t("Rimuovi")} {...({ title: t("Rimuovi") } as object)}
            disabled={busy} onPress={() => removeRow(rows[0]!.id)} style={[styles.action, { backgroundColor: colors.surfaceVariant }]}><SvgIcon shape={iconShapes.trash} size={22} color={colors.onSurfaceVariant} /></StateLayerPressable>}
          {saveButton(rows.length > 1 ? t("Registra tutto ({p0})", { p0: rows.length }) : rows[0]!.kind === 'subscription' ? t("Registra abbonamento") : t("Registra spesa"))}
        </View>}
      </>}
    </Dialog.Content>
    <DeleteChat chat={removing} onRemove={removeChats} onDismiss={() => setRemoving(null)} />
    {scanning && <ArchiveCurrency currency={trip?.currency ?? currency}><ScanReceiptDialog categories={categories} onRead={addScan} onClose={() => setScanning(false)} /></ArchiveCurrency>}
    {browsing && <ChatHistory remote={store} onOpen={(chat) => { setBrowsing(false); show(chat); }} onRemove={removeChats} onClose={() => setBrowsing(false)} />}
  </Dialog></Portal>;
}

// The text of a saved chat: one, or the messages of those saved when this page was a chat.
const textOf = (chat: AiChat) => chat.messages.join('\n').slice(-chatPolicy.maxMessageLength).trim();
// The entries read from the text: the scanned ones are left out when it is read again.
const fromText = (rows: readonly QuickRow[]) => rows.filter((row) => !row.scan);
const tooMany = 'Massimo 30 voci: registrale prima di aggiungerne altre.';
// The page does not stretch across a desktop panel.
const pageWidth = 760;
// The pause after a change before the chat is saved: typing in an entry is one write.
const saveDelay = 1000;

const styles = StyleSheet.create({
  content: { flexGrow: 1, width: '100%', maxWidth: pageWidth, alignSelf: 'center', paddingHorizontal: spacing.lg, paddingBottom: spacing.md, gap: spacing.lg },
  introWide: { maxWidth: 960 },
  centred: { textAlign: 'center' },
  writing: { gap: spacing.sm },
  setup: { alignSelf: 'center', minHeight: layout.minTouch, justifyContent: 'center', paddingHorizontal: spacing.lg },
  link: { textDecorationLine: 'underline' },
  // The text over its actions, growing with it.
  box: { borderRadius: radius.group, padding: spacing.xs },
  boxLabel: { paddingTop: spacing.sm, paddingHorizontal: spacing.lg },
  boxText: { minHeight: 52, paddingTop: spacing.xs } as object,
  // The place of the field while its words arrive.
  heard: { margin: 1, paddingHorizontal: spacing.lg, paddingBottom: spacing.md, overflowWrap: 'anywhere' } as object,
  voice: { gap: spacing.md },
  tools: { flexDirection: 'row', alignItems: 'center', padding: spacing.xs },
  entries: { gap: spacing.sm },
  stale: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  // As wide as the receipt over it.
  again: { width: '100%', maxWidth: 440, alignSelf: 'center' },
  consent: { gap: spacing.md },
  consentHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  consentText: { flex: 1, minWidth: 0, gap: 2 },
  strong: { fontWeight: '600' },
  tile: { width: 44, height: 44, borderRadius: radius.tile, alignItems: 'center', justifyContent: 'center' },
  // The quiet choice as wide as its name, the main one takes the rest.
  pair: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  foot: { marginTop: 'auto' },
  pill: { borderRadius: radius.pill },
  save: { alignSelf: 'stretch' },
  fill: { flexGrow: 1, flexBasis: 0 },
  disc: { width: 40, height: 40, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  action: { width: layout.minTouch, height: layout.minTouch, alignItems: 'center', justifyContent: 'center' },
  grow: { flexGrow: 1, flexBasis: 0, minWidth: 0 },
});
