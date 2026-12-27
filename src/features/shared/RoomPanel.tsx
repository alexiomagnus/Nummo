import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Text } from 'react-native-paper';
import { collection, deleteDoc, doc, onSnapshot, updateDoc } from 'firebase/firestore';
import { Button, CancelButton, ConfirmButton } from '../../components/Button';
import { AppDialog as Dialog } from '../../components/AppDialog';
import { Portal } from '../../components/Portal';
import { TextField } from '../../components/TextField';
import { SelectField } from '../../components/SelectField';
import { civilToday } from '../../domain/policy';
import { normalizeCategoryName, type Category } from '../../domain/category';
import { sharedBalances, type SyncedSharedEntry } from '../../domain/sharedExpense';
import { getDatabase } from '../../services/firebase';
import { invitation, invite } from '../../services/roomInvitation';
import { backendMode } from '../../services/backendConfig';
import { approve, changeEntry, hostRoom } from '../../services/rooms';
import { useI18n } from '../../i18n/I18nProvider';
import { spacing } from '../../theme/tokens';
import { FundField, noFund, type FundChoice } from '../funds/FundField';
import { SharedGroupEditor } from './SharedGroupEditor';
import { SharedEntryEditor } from './SharedEntryEditor';
import { SettlementEditor } from './SettlementEditor';
import { SharedGroupDetail } from './SharedGroupDetail';
import { personName } from './sharedText';
import type { Room, Rooms } from './useRooms';

const stack = { gap: spacing.md };
const failed = 'Operazione non riuscita. Verifica accesso, connessione e dati aggiornati.';
type Props = { state: Rooms; categories: readonly Category[]; funds: readonly FundChoice[] };
export function RoomPanel({ state, categories, funds }: Props) {
  const { t, currency, formatAmount } = useI18n();
  const [name, setName] = useState('');
  const [url, setUrl] = useState(() => invitation(location.href) ? location.href : '');
  const [showJoin, setShowJoin] = useState(Boolean(url));
  const [creating, create] = useState(false);
  const [selected, select] = useState('');
  const [error, fail] = useState('');
  const [busy, wait] = useState(false);
  useEffect(() => {
    const receive = () => {
      if (invitation(location.href)) { setUrl(location.href); setShowJoin(true); }
    };
    window.addEventListener('hashchange', receive);
    return () => window.removeEventListener('hashchange', receive);
  }, []);
  const input = invitation(url);
  const room = state.rooms[selected];
  if (backendMode === 'hybrid') return null;
  return <View style={stack}>
    <Text variant="titleMedium">{t("Gruppi sincronizzati")}</Text>
    {Object.values(state.rooms).map(({ group, host }) => {
      const balance = sharedBalances(group, state.rooms[group.id]!.entries).get(group.self_id)!;
      return <Button key={group.id} mode="outlined" onPress={() => select(group.id)}>
        {group.name} · {host ? t("Ospiti tu") : t("Partecipante")} · {formatAmount(balance)}
      </Button>;
    })}
    {Object.entries(state.messages).map(([id, msg]) => {
      const link = state.links.find(l => invitation(l.url)?.room === id);
      return msg ? <View key={id}><Text role="status">{link && invitation(link.url)?.config.projectId} {t(msg)}</Text>
        <Button onPress={() => { if (link) { setUrl(link.url); setShowJoin(true); } else state.retry(); }}>{t("Riprova")}</Button>
      </View> : null;
    })}
    {state.host && <Button mode="outlined" onPress={() => { fail(''); create(true); }}>{t("Crea gruppo sincronizzato")}</Button>}
    {!showJoin && <Button mode="outlined" onPress={() => setShowJoin(true)}>{t("Partecipa a un gruppo")}</Button>}
    {showJoin && <View style={stack}>
      <TextField label={t("Link di invito")} value={url} onChangeText={setUrl} disabled={busy} />
      {input && <Text>{t("Progetto Firebase di destinazione: {p0}. Continua solo se conosci chi ti invita. Il proprietario vedrà la tua email Google e dovrà approvare la richiesta.", { p0: input.config.projectId })}</Text>}
      {input && input.currency !== currency && <Text accessibilityRole="alert">{t("La valuta del gruppo è diversa da quella del tuo archivio.")} ({input.currency})</Text>}
      <Button mode="contained" disabled={busy || !input || input.currency !== currency} loading={busy} onPress={async () => {
        wait(true); fail('');
        try {
          await state.saveLink(url);
          if (invitation(location.href)) history.replaceState(null, '', location.pathname);
          setUrl(''); setShowJoin(false);
        } catch { fail(failed); } finally { wait(false); }
      }}>{t("Accedi e chiedi accesso")}</Button>
      <Button disabled={busy} onPress={() => setShowJoin(false)}>{t("Annulla")}</Button>
    </View>}
    {error && !creating && <Text accessibilityRole="alert">{t(error)}</Text>}
    {creating && <SharedGroupEditor identity={{ name, set: setName }} entries={[]} ready error={error || null} close={() => { create(false); fail(''); }}
      onSave={async (id, data) => {
        try { await hostRoom(getDatabase(), id, data, currency, normalizeCategoryName(name)); select(id); return true; }
        catch { fail('Verifica che i nomi siano distinti e che le regole Firebase siano aggiornate.'); return false; }
      }} />}
    {room && <RoomView key={selected} room={room} state={state} categories={categories} funds={funds} close={() => select('')} />}
  </View>;
}

function RoomView({ room, state, categories, funds, close }: Props & { room: Room; close: () => void }) {
  const { t } = useI18n();
  const { db, group, uid, entries } = room;
  const [manage, setManage] = useState(false);
  const [record, setRecord] = useState<SyncedSharedEntry>();
  const [editing, edit] = useState(false);
  const [error, fail] = useState<string | null>(null);
  const dismiss = () => { setRecord(undefined); edit(false); fail(null); };
  async function run(action: () => Promise<void>) {
    fail(null);
    try { await action(); return true; } catch { fail(failed); return false; }
  }
  const base = { ready: true, error, close: dismiss, fundChoices: [],
    onSave: (id: string, data: Parameters<typeof changeEntry>[4]) => run(() => changeEntry(db, uid, group, id, data, record)) };
  const remove = async (payments?: readonly SyncedSharedEntry[]) => {
    const ok = !!record && await run(() => changeEntry(db, uid, group, record.id, null, record, payments));
    if (ok) dismiss();
    return ok;
  };
  return <>
    <SharedGroupDetail group={group} entries={entries} categories={categories} canWrite error={error} onClose={close}
      manageLabel={room.host ? t("Inviti") : t("Accesso")} onEdit={() => setManage(true)}
      onAdd={() => edit(true)} onOpen={setRecord} onSettle={(id, debt) => run(() => changeEntry(db, uid, group, id, {
        group_id: group.id, kind: 'settlement', amount_minor: debt.amount_minor, date: civilToday(), description: '',
        payer_id: debt.from, shares: [{ person_id: debt.to, amount_minor: debt.amount_minor }], category_id: null, fund_id: null,
      }))} />
    {manage && <Access room={room} close={() => setManage(false)} />}
    {!editing && record && <Personal room={room} state={state} funds={funds} categories={categories} entry={record} edit={() => edit(true)} close={dismiss} />}
    {editing && (record?.kind === 'settlement'
      ? <SettlementEditor {...base} group={group} record={record} onDelete={remove} />
      : <SharedEntryEditor {...base} collaborative groups={[group]} groupId={group.id} entries={entries} record={record} categories={[]}
          defaultCategoryId="" defaultFundId={noFund} descriptions={[]} onDelete={record && remove} />)}
  </>;
}

function Personal({ state, room, entry, categories, funds, edit, close }: Props & { room: Room; entry: SyncedSharedEntry; edit: () => void; close: () => void }) {
  const { t, formatAmount } = useI18n();
  const { group } = room;
  const line = state.lines[room.cacheKey]?.find(l => l.source === entry.id)?.entry;
  const [fund, pick] = useState(line?.fund_id ?? noFund);
  const [category, choose] = useState(line?.category_id ?? '');
  const [error, fail] = useState(false);
  const mine = entry.payer_id === group.self_id || entry.kind === 'settlement';
  return <Portal><Dialog visible onDismiss={close}>
    <Dialog.Title>{entry.description || t("Rimborso")}</Dialog.Title>
    <View style={stack}>
      <Text>{t("Ha pagato {p0}", { p0: personName(group, entry.payer_id, t) })} · {formatAmount(entry.amount_minor)}</Text>
      {entry.shares.map(s => <Text key={s.person_id}>{personName(group, s.person_id, t)} · {formatAmount(s.amount_minor)}</Text>)}
      {line && <><Text>{t("Scelte personali su questo dispositivo")}</Text>
        {entry.kind === 'expense' && <SelectField label={t("Categoria")} value={category} onChange={choose} options={categories.map(c => ({ value: c.id, label: c.label }))} />}
        {mine && funds.length > 0 && <FundField choices={funds} value={fund} onChange={pick} />}
        <Button mode="contained" onPress={async () => {
          try { await state.assign(group.id, entry, fund === noFund ? null : fund, category || null); close(); }
          catch { fail(true); }
        }}>{t("Conferma scelte personali")}</Button></>}
      {error && <Text accessibilityRole="alert">{t(failed)}</Text>}
      {(room.host || room.authors.get(entry.id) === room.uid) && <Button onPress={edit}>{t("Modifica")}</Button>}
    </View>
    <Dialog.Actions><CancelButton onPress={close}>{t("Chiudi")}</CancelButton></Dialog.Actions>
  </Dialog></Portal>;
}

type Account = { uid: string; email: string; person: string };
function Access({ room, close }: { room: Room; close: () => void }) {
  const { t, currency } = useI18n();
  const { db, group, host, uid } = room;
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [requests, setRequests] = useState<Account[]>([]);
  const [message, show] = useState('');
  const [confirm, ask] = useState('');
  useEffect(() => {
    if (!host) return;
    const stops = ['members', 'requests'].map(path => onSnapshot(collection(db, 'rooms', group.id, path), snap => {
      const rows = snap.docs.map(row => ({ uid: row.id, email: String(row.data().email), person: String(row.data().person) }));
      if (path === 'members') setAccounts(rows); else setRequests(rows);
    }, () => show(failed)));
    return () => stops.forEach(stop => stop());
  }, [db, group.id, host]);
  async function act(action: () => Promise<void>, success = '') {
    try { await action(); show(success); ask(''); } catch { show(failed); }
  }
  const remove = (account: string) => <Button onPress={() => {
    if (confirm !== account) ask(account);
    else void act(() => deleteDoc(doc(db, 'rooms', group.id, 'members', account)));
  }}>{confirm === account ? t("Conferma") : host ? t("Revoca accesso") : t("Abbandona gruppo")}</Button>;
  return <Portal><Dialog visible onDismiss={close}>
    <Dialog.Title>{group.name}</Dialog.Title>
    <View style={stack}>
      <Text>{t("Dopo la revoca restano le quote e i movimenti personali già sincronizzati.")}</Text>
      {host ? group.people.map(p => {
        const member = accounts.find(a => a.person === p.id);
        return <View key={p.id}><Text variant="titleMedium">{p.name}</Text>
          {member ? <><Text selectable>{member.email}</Text>{remove(member.uid)}</>
            : <Button mode="outlined" onPress={() => void act(() => navigator.clipboard.writeText(invite(group.id, p.id, currency)), "Link copiato.")}>{t("Copia invito")}</Button>}
          {requests.filter(a => a.person === p.id).map(a => <View key={a.uid}>
            <Text selectable>{a.email}</Text>
            {!member && <ConfirmButton onPress={() => void act(() => approve(db, group.id, a.uid, p.id))}>{t("Approva accesso")}</ConfirmButton>}
            <Button onPress={() => void act(() => deleteDoc(doc(db, 'rooms', group.id, 'requests', a.uid)))}>{t("Rifiuta")}</Button>
          </View>)}
        </View>;
      }) : remove(uid)}
      {host && <Button onPress={() => {
        if (confirm !== 'close') ask('close');
        else void act(() => updateDoc(doc(db, 'rooms', group.id), { closed: true }));
      }}>{confirm === 'close' ? t("Conferma chiusura per tutti") : t("Chiudi gruppo")}</Button>}
      {confirm === 'close' && <Text>{t("La chiusura è definitiva. I dati restano nel progetto Firebase e il gruppo non sarà più accessibile dall’app.")}</Text>}
      {message && <Text role="status">{t(message)}</Text>}
    </View>
    <Dialog.Actions><CancelButton onPress={close}>{t("Chiudi")}</CancelButton></Dialog.Actions>
  </Dialog></Portal>;
}
