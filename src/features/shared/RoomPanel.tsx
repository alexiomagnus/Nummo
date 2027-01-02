import { useEffect, useRef, useState } from 'react';
import { HelperText } from 'react-native-paper';
import { ActionRow, ListGroup } from '../../components/ActionList';
import { DeleteDialog } from '../../components/DeleteAction';
import { iconShapes } from '../../components/SvgIcon';
import { civilToday } from '../../domain/policy';
import type { RankedMerchant } from '../../domain/merchant';
import type { Category } from '../../domain/category';
import { repaymentFund, type SharedDebt, type SharedEntryData, type SyncedSharedEntry } from '../../domain/sharedExpense';
import { getDatabase } from '../../services/firebase';
import { invitation } from '../../services/roomInvitation';
import { forgetJoin, pendingJoin } from '../../services/roomSignIn';
import { removeOriginalEntries } from '../../services/roomTransfer';
import { changeEntry, disconnectGuests } from '../../services/rooms';
import { signInError } from '../session/signInError';
import { useI18n } from '../../i18n/I18nProvider';
import { noFund, type FundChoice } from '../funds/FundField';
import { RoomAccess } from './RoomAccess';
import { RoomEditor } from './RoomEditor';
import { RoomJoin, leaveInvitation } from './RoomJoin';
import { SharedEntryEditor } from './SharedEntryEditor';
import { SettlementEditor } from './SettlementEditor';
import { SharedGroupDetail } from './SharedGroupDetail';
import { SyncedEntryDetail } from './SyncedEntryDetail';
import { PicturesContext } from './pictures';
import { roomLocked, roomMerchantRefused, roomSaveFailed, type Room, type Rooms } from './useRooms';

const failed = roomSaveFailed;
type Props = { createCategory: (id: string, label: string) => Promise<void>; state: Rooms; merchants: readonly RankedMerchant[]; categories: readonly Category[]; funds: readonly FundChoice[]; allFunds: readonly FundChoice[]; defaultFundId: string };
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
export function RoomPanel({ selected, select, joining, join, profile, saveProfile, state, merchants, categories, funds, allFunds, defaultFundId, createCategory }: Props & { selected: string; select: (id: string) => void; joining: boolean; join: (open: boolean) => void; profile: string; saveProfile: (name: string) => void }) {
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
    {room && <RoomView createCategory={createCategory} key={selected} room={room} state={state} merchants={merchants} categories={categories} funds={funds} allFunds={allFunds} defaultFundId={defaultFundId} close={() => select('')} />}
  </>;
}

function RoomView({ room, state, merchants, categories, funds, allFunds, defaultFundId, close, createCategory }: Props & { room: Room; close: () => void }) {
  const { t } = useI18n();
  const { db, group, uid, entries } = room;
  const [manage, setManage] = useState(false);
  const [renaming, setRenaming] = useState(false);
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
  const locked = roomLocked(room);
  // The fund stays on this device, in the personal line of the entry: the group never receives it.
  const savedFund = (record && state.lines[room.cacheKey]?.find(l => l.source === record.id)?.entry.fund_id) ?? null;
  const editable = record && { ...record, fund_id: savedFund };
  const fundable = !record || state.counts(record);
  const save = async (id: string, data: SharedEntryData, suggestion?: string) => {
    warn(false); fail(null);
    const outcome = await state.saveEntry(id, data, record, suggestion);
    if (outcome === 'refused') { fail(roomMerchantRefused); return false; }
    if (outcome === 'failed') { fail(failed); return false; }
    // The entry is saved by now: a fund left out is said in the group, never as a failed save.
    warn(outcome === 'unassigned');
    return true;
  };
  const base = { ready: !locked, error, close: dismiss, onSave: save,
    // All of them even with the funds hidden, so the one in use is kept.
    fundChoices: fundable ? allFunds.filter(({ fund }) => !fund.archived || fund.id === savedFund) : [] };
  // "Segna pagato": the owner's debt leaves the fund chosen on the expenses, kept in the personal lines.
  const settle = (id: string, debt: SharedDebt) => {
    const planned = new Map(state.lines[room.cacheKey]?.map((l) => [l.source, l.entry.fund_id]));
    const wanted = debt.from === group.self_id ? repaymentFund(group, entries, (entry) => planned.get(entry.id) ?? null) : null;
    return save(id, { group_id: group.id, kind: 'settlement', amount_minor: debt.amount_minor, date: civilToday(), description: '',
      payer_id: debt.from, shares: [{ person_id: debt.to, amount_minor: debt.amount_minor }], category_id: null,
      fund_id: funds.some(({ fund }) => fund.id === wanted) ? wanted! : null });
  };
  const remove = async (payments?: readonly SyncedSharedEntry[]) => {
    const ok = !!record && await run(() => changeEntry(db, uid, group, record.id, null, record, payments));
    if (ok) dismiss();
    return ok;
  };
  return <PicturesContext.Provider value={room.pictures}>
    <SharedGroupDetail group={group} entries={entries} categories={categories} canWrite={!locked} error={locked ? "Trasferimento in corso. Il gruppo è in sola lettura." : error ?? (unfunded ? "Voce salvata, ma il fondo non è stato registrato. Apri la voce e conferma il fondo." : room.requests ? null : failed)} onClose={close}
      access={{ label: !room.host ? t("Accesso") : requests.length ? t("Partecipanti ({p0})", { p0: requests.length }) : t("Partecipanti"), open: () => setManage(true) }}
      onEdit={room.host && !room.transfer ? () => setRenaming(true) : undefined} onOpen={setRecord} onSettle={settle} />
    {manage && <RoomAccess requests={requests} state={state} room={room} close={() => setManage(false)} />}
    {renaming && <RoomEditor room={room} close={() => setRenaming(false)} />}
    {!editing && record && <SyncedEntryDetail key={record.id} group={group} entry={record} line={state.lines[room.cacheKey]?.find(l => l.source === record.id)?.entry}
      suggestion={room.suggestions.get(record.id)} categories={categories} funds={funds} failed={failed} onCreateCategory={createCategory}
      onAssign={(fund, category) => state.assign(group.id, record, fund, category)} close={dismiss}
      onEdit={(!room.transfer || room.transfer.phase === 'offer') && (room.host || room.authors.get(record.id) === uid) ? () => edit(true) : undefined} />}
    {editing && editable && (editable.kind === 'settlement'
      ? <SettlementEditor {...base} group={group} record={editable} onDelete={remove} />
      : <SharedEntryEditor {...base} collaborative initialSuggestion={room.suggestions.get(editable.id)} group={group} entries={entries} record={editable} categories={categories}
          defaultFundId={defaultFundId || noFund} descriptions={[]} merchants={merchants} onDelete={remove} />)}
  </PicturesContext.Provider>;
}
