import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { HelperText, Text } from 'react-native-paper';
import { ActionRow, ListGroup } from '../../components/ActionList';
import { Button, CancelButton } from '../../components/Button';
import { AppDialog as Dialog } from '../../components/AppDialog';
import { DeleteDialog } from '../../components/DeleteAction';
import { Portal } from '../../components/Portal';
import { SelectField } from '../../components/SelectField';
import { iconShapes } from '../../components/SvgIcon';
import { civilToday } from '../../domain/policy';
import { proposedCategory } from '../../domain/roomLedger';
import { categoryNameError, findCategoryByName, type Category } from '../../domain/category';
import { type SharedEntryData, type SyncedSharedEntry } from '../../domain/sharedExpense';
import { getDatabase } from '../../services/firebase';
import { invitation } from '../../services/roomInvitation';
import { forgetJoin, pendingJoin } from '../../services/roomSignIn';
import { removeOriginalEntries } from '../../services/roomTransfer';
import { changeEntry, disconnectGuests } from '../../services/rooms';
import { signInError } from '../session/signInError';
import { useI18n } from '../../i18n/I18nProvider';
import { spacing } from '../../theme/tokens';
import { FundField, noFund, type FundChoice } from '../funds/FundField';
import { RoomAccess } from './RoomAccess';
import { RoomJoin, leaveInvitation } from './RoomJoin';
import { SharedEntryEditor } from './SharedEntryEditor';
import { SettlementEditor } from './SettlementEditor';
import { SharedGroupDetail } from './SharedGroupDetail';
import { PicturesContext } from './pictures';
import { personName } from './sharedText';
import type { Room, Rooms } from './useRooms';

// The body of a panel, inside its edges.
const body = { gap: spacing.md, paddingHorizontal: spacing.xl, paddingVertical: spacing.sm };
const failed = 'Operazione non riuscita. Verifica accesso, connessione e dati aggiornati.';
type Props = { createCategory: (id: string, label: string) => Promise<void>; state: Rooms; categories: readonly Category[]; funds: readonly FundChoice[]; allFunds: readonly FundChoice[]; defaultFundId: string };
// Why joining failed, in words: only bounded codes are shown, never the message of the SDK.
function joinError(reason: unknown): string {
  const code = (reason as { code?: unknown } | null)?.code;
  if (typeof code !== 'string') return failed;
  if (code.startsWith('auth/')) return signInError(code) ?? 'Accesso con Google non completato: la finestra è stata chiusa. Riprova.';
  if (code === 'permission-denied') return 'Richiesta rifiutata: il link è scaduto, sostituito o sospeso. Chiedi un nuovo link a chi ospita il gruppo.';
  if (code === 'unavailable') return 'Il progetto di chi ospita non risponde. Controlla la connessione e riprova.';
  return failed;
}
// What the synced groups add to the list of Condivise: their notices, the screen to join one and the open group.
export function RoomPanel({ selected, select, joining, join, profile, saveProfile, state, categories, funds, allFunds, defaultFundId, createCategory }: Props & { selected: string; select: (id: string) => void; joining: boolean; join: (open: boolean) => void; profile: string; saveProfile: (name: string) => void }) {
  const { t } = useI18n();
  const [url, setUrl] = useState(() => pendingJoin()?.url ?? (invitation(location.href) ? location.href : ''));
  // An invitation opens the screen by itself.
  const [invited, setInvited] = useState(Boolean(url));
  const showJoin = invited || joining;
  const setShowJoin = (open: boolean) => { setInvited(open); if (!open) join(false); };
  const [error, fail] = useState('');
  // The copy asked about stays while the dialog closes.
  const [purge, setPurge] = useState<{ id: string; label: string }>();
  const [asking, setAsking] = useState(false);
  const [busy, wait] = useState(false);
  useEffect(() => {
    const receive = () => {
      if (invitation(location.href)) { fail(''); setUrl(location.href); setInvited(true); }
    };
    window.addEventListener('hashchange', receive);
    return () => window.removeEventListener('hashchange', receive);
  }, []);
  const enter = async (link: string, name: string, from?: string, returned = false) => {
    wait(true); fail('');
    try {
      await state.saveLink(link, name, from, returned ? 'returned' : 'ask');
      leaveInvitation();
      setUrl(''); setShowJoin(false);
    } catch (reason) { fail(joinError(reason)); } finally { wait(false); }
  };
  // Back from Google (roomSignIn.ts): the request goes on by itself, once.
  const resume = useRef(enter);
  useEffect(() => {
    const pending = pendingJoin();
    if (!pending) return;
    forgetJoin();
    void resume.current(pending.url, pending.name, pending.from, true);
  }, []);
  const room = state.rooms[selected];
  const project = (id: string) => invitation(state.links.find(l => invitation(l.url)?.room === id)?.url ?? '')?.config.projectId;
  const notices = Object.keys(state.redirects).length + Object.values(state.messages).filter(Boolean).length + Object.keys(state.originals).length + state.links.length > 0;
  return <>
    {notices && <ListGroup icon={iconShapes.cloud} label={t("Gruppi sincronizzati")}>
      {Object.entries(state.redirects).map(([id, url]) => <ActionRow key={`moved:${id}`} icon={iconShapes.key} title={t("Continua con Google")} disabled={busy}
        subtitle={t("Il gruppo è stato trasferito al progetto {p0}. Continua con lo stesso account Google.", { p0: invitation(url)!.config.projectId })}
        onPress={async () => {
          wait(true); fail('');
          try { await state.saveLink(url, '', id); } catch { fail(failed); } finally { wait(false); }
        }} />)}
      {Object.entries(state.messages).map(([id, msg]) => msg ? <ActionRow key={`message:${id}`} icon={iconShapes.alert} title={t("Riprova")} subtitle={[project(id), t(msg)].filter(Boolean).join(' · ')}
        onPress={() => {
          const link = state.links.find(l => invitation(l.url)?.room === id);
          if (link) { fail(''); setUrl(link.url); setInvited(true); } else state.retry();
        }} /> : null)}
      {Object.entries(state.originals).map(([id, label]) => <ActionRow key={`original:${id}`} icon={iconShapes.trash} tone="error" title={t("Elimina la copia originale")} disabled={busy}
        subtitle={t("Trasferimento completato. La copia originale di {p0} è in sola lettura.", { p0: label })} onPress={() => { fail(''); setPurge({ id, label }); setAsking(true); }} />)}
      {state.links.length > 0 && <ActionRow icon={iconShapes.lock} title={t("Disconnetti gli account invitati")} arrow={false} onPress={async () => {
        fail('');
        try { await disconnectGuests(); } catch { fail(failed); }
      }} />}
    </ListGroup>}
    {error && !showJoin && <HelperText type="error" accessibilityRole="alert">{t(error)}</HelperText>}
    {purge && <DeleteDialog visible={asking} name={purge.label} title={t("Eliminare la copia originale di {p0}?", { p0: purge.label })} onDismiss={() => setAsking(false)}
      description={t("Elimini solo le vecchie spese e i rimborsi. Il collegamento per gli invitati resta attivo. L’operazione è definitiva.")}
      onConfirm={async () => {
        try { await removeOriginalEntries(getDatabase(), purge.id); return true; } catch { fail(failed); setAsking(false); return false; }
      }} />}
    {showJoin && <RoomJoin url={url} onChangeUrl={(value) => { setUrl(value); fail(''); }} busy={busy} error={error || null} profile={profile} saveProfile={saveProfile} onJoin={(name) => enter(url, name)}
      close={() => { leaveInvitation(); setUrl(''); setShowJoin(false); fail(''); }} />}
    {room && <RoomView createCategory={createCategory} key={selected} room={room} state={state} categories={categories} funds={funds} allFunds={allFunds} defaultFundId={defaultFundId} close={() => select('')} />}
  </>;
}

function RoomView({ room, state, categories, funds, allFunds, defaultFundId, close, createCategory }: Props & { room: Room; close: () => void }) {
  const { t } = useI18n();
  const { db, group, uid, entries } = room;
  const [manage, setManage] = useState(false);
  const [record, setRecord] = useState<SyncedSharedEntry>();
  const [editing, edit] = useState(false);
  const [error, fail] = useState<string | null>(null);
  const [unfunded, warn] = useState(false);
  const dismiss = () => { setRecord(undefined); edit(false); fail(null); };
  async function run(action: () => Promise<void>) {
    fail(null);
    try { await action(); return true; } catch { fail(failed); return false; }
  }
  const requests = room.requests ?? [];
  const locked = room.transfer?.phase === 'copying' || room.transfer?.phase === 'moved';
  // The fund stays on this device, in the personal line of the entry: the group never receives it.
  const savedFund = (record && state.lines[room.cacheKey]?.find(l => l.source === record.id)?.entry.fund_id) ?? null;
  const editable = record && { ...record, fund_id: savedFund };
  const fundable = !record || state.counts(record);
  const save = async (id: string, data: SharedEntryData, suggestion?: string) => {
    warn(false);
    if (!await run(() => changeEntry(db, uid, group, id, data, record, [], suggestion))) return false;
    const involved = data.payer_id === group.self_id || (data.kind === 'settlement' && data.shares[0]?.person_id === group.self_id);
    // The entry is saved by now: a fund left out is said in the group, never as a failed save.
    if (fundable && involved && (data.fund_id || savedFund)) warn(!await state.chooseFund(group.id, id, (record?.revision ?? 0) + 1, data.fund_id));
    return true;
  };
  const base = { ready: !locked, error, close: dismiss, onSave: save,
    // All of them even with the funds hidden, so the one in use is kept.
    fundChoices: fundable ? allFunds.filter(({ fund }) => !fund.archived || fund.id === savedFund) : [] };
  const remove = async (payments?: readonly SyncedSharedEntry[]) => {
    const ok = !!record && await run(() => changeEntry(db, uid, group, record.id, null, record, payments));
    if (ok) dismiss();
    return ok;
  };
  return <PicturesContext.Provider value={room.pictures}>
    <SharedGroupDetail group={group} entries={entries} categories={categories} canWrite={!locked} error={locked ? "Trasferimento in corso. Il gruppo è in sola lettura." : error ?? (unfunded ? "Voce salvata, ma il fondo non è stato registrato. Apri la voce e conferma il fondo." : room.requests ? null : failed)} onClose={close}
      manageLabel={!room.host ? t("Accesso") : requests.length ? t("Partecipanti ({p0})", { p0: requests.length }) : t("Partecipanti")} onEdit={() => setManage(true)}
      onAdd={() => { if (!locked) edit(true); }} onOpen={setRecord} onSettle={(id, debt) => run(() => changeEntry(db, uid, group, id, {
        group_id: group.id, kind: 'settlement', amount_minor: debt.amount_minor, date: civilToday(), description: '',
        payer_id: debt.from, shares: [{ person_id: debt.to, amount_minor: debt.amount_minor }], category_id: null, fund_id: null,
      }))} />
    {manage && <RoomAccess requests={requests} state={state} room={room} close={() => setManage(false)} />}
    {!editing && record && <Personal createCategory={createCategory} room={room} state={state} funds={funds} categories={categories} entry={record} edit={() => edit(true)} close={dismiss} />}
    {editing && (record?.kind === 'settlement'
      ? <SettlementEditor {...base} group={group} record={editable!} onDelete={remove} />
      : <SharedEntryEditor {...base} collaborative initialSuggestion={record && room.suggestions.get(record.id)} groups={[group]} groupId={group.id} entries={entries} record={editable} categories={categories}
          defaultCategoryId="" defaultFundId={defaultFundId || noFund} descriptions={[]} onDelete={record && remove} />)}
  </PicturesContext.Provider>;
}

function Personal({ createCategory, state, room, entry, categories, funds, edit, close }: Omit<Props, 'allFunds' | 'defaultFundId'> & { room: Room; entry: SyncedSharedEntry; edit: () => void; close: () => void }) {
  const { t, formatAmount } = useI18n();
  const { group } = room;
  const line = state.lines[room.cacheKey]?.find(l => l.source === entry.id)?.entry;
  const [fund, pick] = useState(line?.fund_id ?? noFund);
  const suggestion = room.suggestions.get(entry.id);
  const match = suggestion && findCategoryByName(categories, suggestion);
  const [selection, choose] = useState<string>();
  const category = selection ?? proposedCategory(categories, line?.category_id ?? null, suggestion);
  const [creationId] = useState(() => crypto.randomUUID());
  const [creating, setCreating] = useState(false);
  const [error, fail] = useState(false);
  const mine = entry.payer_id === group.self_id || entry.kind === 'settlement';
  return <Portal><Dialog visible onDismiss={close}>
    <Dialog.Title>{entry.description || t("Rimborso")}</Dialog.Title>
    <View style={body}>
      <Text>{t("Ha pagato {p0}", { p0: personName(group, entry.payer_id, t) })} · {formatAmount(entry.amount_minor)}</Text>
      {entry.shares.map(s => <Text key={s.person_id}>{personName(group, s.person_id, t)} · {formatAmount(s.amount_minor)}</Text>)}
      {line && <><Text>{t("Scelte personali su questo dispositivo")}</Text>
        {suggestion && <Text>{t("Categoria suggerita: {p0}", { p0: suggestion })}</Text>}
        {suggestion && !match && !categoryNameError(suggestion, categories) && <Button disabled={creating} onPress={async () => {
          setCreating(true);
          try { await createCategory(creationId, suggestion); choose(creationId); }
          catch { fail(true); } finally { setCreating(false); }
        }}>{t("Crea categoria personale")}</Button>}
        {entry.kind === 'expense' && <SelectField label={t("Categoria")} value={category} onChange={choose} options={[{ value: '', label: t("Senza categoria") }, ...categories.map(c => ({ value: c.id, label: c.label }))]} />}
        {mine && funds.length > 0 && <FundField choices={funds} value={fund} onChange={pick} />}
        <Button mode="contained" onPress={async () => {
          try { await state.assign(group.id, entry, fund === noFund ? null : fund, category || null); close(); }
          catch { fail(true); }
        }}>{t("Conferma scelte personali")}</Button></>}
      {error && <Text accessibilityRole="alert">{t(failed)}</Text>}
      {(!room.transfer || room.transfer.phase === 'offer') && (room.host || room.authors.get(entry.id) === room.uid) && <Button onPress={edit}>{t("Modifica")}</Button>}
    </View>
    <Dialog.Actions><CancelButton onPress={close}>{t("Chiudi")}</CancelButton></Dialog.Actions>
  </Dialog></Portal>;
}
