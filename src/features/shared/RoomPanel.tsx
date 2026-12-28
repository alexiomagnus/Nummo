import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Text } from 'react-native-paper';
import { getAuth } from 'firebase/auth';
import { collection, deleteDoc, doc, onSnapshot, updateDoc } from 'firebase/firestore';
import { Button, CancelButton, ConfirmButton } from '../../components/Button';
import { AppDialog as Dialog } from '../../components/AppDialog';
import { Portal } from '../../components/Portal';
import { TextField } from '../../components/TextField';
import { SelectField } from '../../components/SelectField';
import { civilToday } from '../../domain/policy';
import { proposedCategory } from '../../domain/roomLedger';
import { categoryNameError, findCategoryByName, normalizeCategoryName, type Category } from '../../domain/category';
import { sharedBalances, type SyncedSharedEntry } from '../../domain/sharedExpense';
import { currentOwner, getDatabase } from '../../services/firebase';
import { invitation, invite } from '../../services/roomInvitation';
import { activeFirebaseConfig } from '../../services/backendConfig';
import { cancel, offer, removeOriginalEntries, transferRoom } from '../../services/roomTransfer';
import { approve, changeEntry, disconnectGuests, hostRoom } from '../../services/rooms';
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
type Props = { createCategory: (id: string, label: string) => Promise<void>; state: Rooms; categories: readonly Category[]; funds: readonly FundChoice[] };
export function RoomPanel({ state, categories, funds, createCategory }: Props) {
  const { t, currency, formatAmount } = useI18n();
  const [name, setName] = useState('');
  const [url, setUrl] = useState(() => invitation(location.href) ? location.href : '');
  const [showJoin, setShowJoin] = useState(Boolean(url));
  const [creating, create] = useState(false);
  const [selected, select] = useState('');
  const [error, fail] = useState('');
  const [purge, setPurge] = useState('');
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
  return <View style={stack}>
    <Text variant="titleMedium">{t("Gruppi sincronizzati")}</Text>
    {Object.entries(state.redirects).map(([id, url]) => <View key={id} style={stack}>
      <Text>{t("Il gruppo è stato trasferito al progetto {p0}. Continua con lo stesso account Google.", { p0: invitation(url)!.config.projectId })}</Text>
      <Button mode="contained" disabled={busy} onPress={async () => {
        wait(true); fail('');
        try { await state.saveLink(url, id); } catch { fail(failed); } finally { wait(false); }
      }}>{t("Continua con Google")}</Button>
    </View>)}
    {Object.values(state.rooms).map(({ group, host, transfer, uid }) => {
      const balance = sharedBalances(group, state.rooms[group.id]!.entries).get(group.self_id)!;
      return <View key={group.id}>
        {transfer?.target === uid && <Text role="status">{t("Apri Accesso per gestire il trasferimento.")}</Text>}
        <Button mode="outlined" onPress={() => select(group.id)}>
        {group.name} · {host ? t("Ospiti tu") : t("Partecipante")} · {formatAmount(balance)}
      </Button></View>;
    })}
    {Object.entries(state.messages).map(([id, msg]) => {
      const link = state.links.find(l => invitation(l.url)?.room === id);
      return msg ? <View key={id}><Text role="status">{link && invitation(link.url)?.config.projectId} {t(msg)}</Text>
        <Button onPress={() => { if (link) { setUrl(link.url); setShowJoin(true); } else state.retry(); }}>{t("Riprova")}</Button>
      </View> : null;
    })}
    {Object.entries(state.originals).map(([id, label]) => <View key={id}>
      <Text>{t("Trasferimento completato. La copia originale di {p0} è in sola lettura.", { p0: label })}</Text>
      {purge === id && <Text>{t("Elimini solo le vecchie spese e i rimborsi. Il collegamento per gli invitati resta attivo. L’operazione è definitiva.")}</Text>}
      <Button disabled={busy} onPress={async () => {
        if (purge !== id) { setPurge(id); return; }
        wait(true);
        try { await removeOriginalEntries(getDatabase(), id); setPurge(''); } catch { fail(failed); } finally { wait(false); }
      }}>{purge === id ? t("Conferma eliminazione della copia") : t("Elimina la copia originale")}</Button>
      {purge === id && <Button onPress={() => setPurge('')}>{t("Annulla")}</Button>}
    </View>)}
    {state.links.length > 0 && <Button onPress={async () => {
      try { await disconnectGuests(); } catch { fail(failed); }
    }}>{t("Disconnetti gli account invitati")}</Button>}
    {state.host && <Button mode="outlined" onPress={() => { fail(''); create(true); }}>{t("Crea gruppo sincronizzato")}</Button>}
    {!showJoin && <Button mode="outlined" onPress={() => setShowJoin(true)}>{t("Partecipa a un gruppo")}</Button>}
    {showJoin && <View style={stack}>
      <TextField label={t("Link di invito")} value={url} onChangeText={setUrl} disabled={busy} />
      {input?.recover && <Text>{t("Progetto {p0}. Usa lo stesso account Google già autorizzato nel gruppo.", { p0: input.config.projectId })}</Text>}
      {input && !input.recover && <Text>{t("Progetto Firebase di destinazione: {p0}. Continua solo se conosci chi ti invita. Il proprietario vedrà la tua email Google e dovrà approvare la richiesta.", { p0: input.config.projectId })}</Text>}
      {input && <Text>{t("L’accesso resta attivo su questo dispositivo finché non ti disconnetti o scade la sessione.")}</Text>}
      {input && input.currency !== currency && <Text accessibilityRole="alert">{t("La valuta del gruppo è diversa da quella del tuo archivio.")} ({input.currency})</Text>}
      <Button mode="contained" disabled={busy || !input || input.currency !== currency} loading={busy} onPress={async () => {
        wait(true); fail('');
        try {
          await state.saveLink(url);
          if (invitation(location.href)) history.replaceState(null, '', location.pathname);
          setUrl(''); setShowJoin(false);
        } catch { fail(failed); } finally { wait(false); }
      }}>{input?.recover ? t("Continua con Google") : t("Accedi e chiedi accesso")}</Button>
      <Button disabled={busy} onPress={() => setShowJoin(false)}>{t("Annulla")}</Button>
    </View>}
    {error && !creating && <Text accessibilityRole="alert">{t(error)}</Text>}
    {creating && <SharedGroupEditor identity={{ name, set: setName }} entries={[]} ready error={error || null} close={() => { create(false); fail(''); }}
      onSave={async (id, data) => {
        try { await hostRoom(getDatabase(), id, data, currency, normalizeCategoryName(name)); select(id); return true; }
        catch { fail('Verifica che i nomi siano distinti e che le regole Firebase siano aggiornate.'); return false; }
      }} />}
    {room && <RoomView createCategory={createCategory} key={selected} room={room} state={state} categories={categories} funds={funds} close={() => select('')} />}
  </View>;
}

function RoomView({ room, state, categories, funds, close, createCategory }: Props & { room: Room; close: () => void }) {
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
  const locked = room.transfer?.phase === 'copying' || room.transfer?.phase === 'moved';
  const base = { ready: !locked, error, close: dismiss, fundChoices: [],
    onSave: (id: string, data: Parameters<typeof changeEntry>[4], suggestion?: string) => run(() => changeEntry(db, uid, group, id, data, record, [], suggestion)) };
  const remove = async (payments?: readonly SyncedSharedEntry[]) => {
    const ok = !!record && await run(() => changeEntry(db, uid, group, record.id, null, record, payments));
    if (ok) dismiss();
    return ok;
  };
  return <>
    <SharedGroupDetail group={group} entries={entries} categories={categories} canWrite={!locked} error={locked ? "Trasferimento in corso. Il gruppo è in sola lettura." : error} onClose={close}
      manageLabel={room.host ? t("Inviti") : t("Accesso")} onEdit={() => setManage(true)}
      onAdd={() => { if (!locked) edit(true); }} onOpen={setRecord} onSettle={(id, debt) => run(() => changeEntry(db, uid, group, id, {
        group_id: group.id, kind: 'settlement', amount_minor: debt.amount_minor, date: civilToday(), description: '',
        payer_id: debt.from, shares: [{ person_id: debt.to, amount_minor: debt.amount_minor }], category_id: null, fund_id: null,
      }))} />
    {manage && <Access state={state} room={room} close={() => setManage(false)} />}
    {!editing && record && <Personal createCategory={createCategory} room={room} state={state} funds={funds} categories={categories} entry={record} edit={() => edit(true)} close={dismiss} />}
    {editing && (record?.kind === 'settlement'
      ? <SettlementEditor {...base} group={group} record={record} onDelete={remove} />
      : <SharedEntryEditor {...base} collaborative initialSuggestion={record && room.suggestions.get(record.id)} groups={[group]} groupId={group.id} entries={entries} record={record} categories={categories}
          defaultCategoryId="" defaultFundId={noFund} descriptions={[]} onDelete={record && remove} />)}
  </>;
}

function Personal({ createCategory, state, room, entry, categories, funds, edit, close }: Props & { room: Room; entry: SyncedSharedEntry; edit: () => void; close: () => void }) {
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
    <View style={stack}>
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

type Account = { advanced: boolean; google?: string; uid: string; email: string; person: string };
function Access({ room, close, state }: { state: Rooms; room: Room; close: () => void }) {
  const { t, currency } = useI18n();
  const { db, group, host, uid } = room;
  const [working, setWorking] = useState(false);
  const [grants, setGrants] = useState<Account[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [requests, setRequests] = useState<Account[]>([]);
  const [message, show] = useState('');
  const [confirm, ask] = useState('');
  useEffect(() => {
    if (!host) return;
    const stops = ['members', 'requests', 'grants'].map(path => onSnapshot(collection(db, 'rooms', group.id, path), snap => {
      const rows = snap.docs.map(row => ({ uid: row.id, google: row.data().google, advanced: row.data().advanced === true, email: String(row.data().email), person: String(row.data().person) }));
      if (path === 'members') setAccounts(rows); else if (path === 'requests') setRequests(rows); else setGrants(rows);
    }, () => show(failed)));
    return () => stops.forEach(stop => stop());
  }, [db, group.id, host]);
  async function act(action: () => Promise<void>, success = '') {
    if (working) return;
    setWorking(true); show('');
    try { await action(); show(success); ask(''); } catch { show(failed); } finally { setWorking(false); }
  }
  const move = room.transfer;
  const recipient = move?.target === uid;
  const locked = move && move.phase !== 'offer';
  const remove = (account: string) => <Button onPress={() => {
    if (confirm !== account) ask(account);
    else void act(() => deleteDoc(doc(db, 'rooms', group.id, 'members', account)));
  }}>{confirm === account ? t("Conferma") : host ? t("Revoca accesso") : t("Abbandona gruppo")}</Button>;
  return <Portal><Dialog visible onDismiss={close}>
    <Dialog.Title>{group.name}</Dialog.Title>
    <View style={stack}>
      <Text>{t("Dopo la revoca restano le quote e i movimenti personali già sincronizzati.")}</Text>
      {host && accounts.some(a => !a.google) && <Text>{t("Prima del trasferimento, i membri con la versione precedente devono riaprire il gruppo e accedere con Google.")}</Text>}
      {move && <View style={stack}>
        <Text>{recipient ? t("Ti è stata proposta la proprietà del gruppo.") : t("Trasferimento di proprietà in corso.")}</Text>
        {recipient && state.host && <Text>{t("Usa in entrambi i progetti lo stesso account Google. L’annullamento può lasciare una copia incompleta nel progetto di destinazione.")}</Text>}
        {recipient && state.host && <ConfirmButton disabled={working} loading={working} onPress={() => void act(async () => {
          const user = getAuth(db.app).currentUser;
          if (!user || !activeFirebaseConfig) throw Error();
          await transferRoom(db, group.id, move.attempt, getDatabase(), activeFirebaseConfig, user, currentOwner());
          close();
        })}>{move.phase === 'offer' ? t("Accetta e trasferisci") : t("Riprendi trasferimento")}</ConfirmButton>}
        {(host || recipient) && move.phase !== 'moved' && <Button disabled={working} onPress={() => void act(() => cancel(db, group.id, move.attempt))}>
          {recipient && !locked ? t("Rifiuta") : t("Annulla trasferimento")}
        </Button>}
      </View>}
      {!locked && (host ? group.people.map(p => {
        const member = accounts.find(a => a.person === p.id);
        const grant = grants.find(a => a.person === p.id);
        return <View key={p.id}><Text variant="titleMedium">{p.name}</Text>
          {grant ? <><Text selectable>{grant.email}</Text>
            <Button onPress={() => void act(() => navigator.clipboard.writeText(invite(group.id, p.id, currency, undefined, true)), "Link copiato.")}>{t("Copia link di recupero")}</Button>
            <Button onPress={() => confirm === grant.uid ? void act(() => deleteDoc(doc(db, 'rooms', group.id, 'grants', grant.uid))) : ask(grant.uid)}>
              {confirm === grant.uid ? t("Conferma") : t("Revoca accesso")}</Button></> :
          member ? <><Text selectable>{member.email}</Text>{move?.target !== member.uid && remove(member.uid)}
            {confirm === 'offer:' + member.uid && <Text>{t("Il nuovo proprietario riceverà lo storico, le email e gli identificativi Google dei membri autorizzati. Durante la copia le modifiche saranno sospese.")}</Text>}
            {!move && member.advanced && accounts.every(a => a.google) && <Button mode="outlined" disabled={working} onPress={() => {
              if (confirm !== 'offer:' + member.uid) ask('offer:' + member.uid);
              else void act(() => offer(db, group.id, currentOwner(), member.uid));
            }}>{confirm === 'offer:' + member.uid ? t("Conferma trasferimento a {p0}", { p0: p.name }) : t("Trasferisci proprietà")}</Button>}
            {member.google && <Button onPress={() => void act(() => navigator.clipboard.writeText(invite(group.id, p.id, currency, undefined, true)), "Link copiato.")}>{t("Copia link di recupero")}</Button>}
            {!member.advanced && <Text>{t("Per ospitare serve la modalità Avanzata.")}</Text>}</>
            : <Button mode="outlined" onPress={() => void act(() => navigator.clipboard.writeText(invite(group.id, p.id, currency)), "Link copiato.")}>{t("Copia invito")}</Button>}
          {requests.filter(a => a.person === p.id).map(a => <View key={a.uid}>
            <Text selectable>{a.email}</Text>
            {!member && !grant && <ConfirmButton onPress={() => void act(() => approve(db, group.id, a.uid, p.id))}>{t("Approva accesso")}</ConfirmButton>}
            <Button onPress={() => void act(() => deleteDoc(doc(db, 'rooms', group.id, 'requests', a.uid)))}>{t("Rifiuta")}</Button>
          </View>)}
        </View>;
      }) : !recipient && remove(uid))}
      {host && !move && <Button onPress={() => {
        if (confirm !== 'close') ask('close');
        else void act(() => updateDoc(doc(db, 'rooms', group.id), { closed: true }));
      }}>{confirm === 'close' ? t("Conferma chiusura per tutti") : t("Chiudi gruppo")}</Button>}
      {confirm === 'close' && <Text>{t("La chiusura è definitiva. I dati restano nel progetto Firebase e il gruppo non sarà più accessibile dall’app.")}</Text>}
      {message && <Text role="status">{t(message)}</Text>}
    </View>
    <Dialog.Actions><CancelButton onPress={close}>{t("Chiudi")}</CancelButton></Dialog.Actions>
  </Dialog></Portal>;
}
