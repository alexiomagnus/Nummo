import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { getAuth } from 'firebase/auth';
import { collection, doc, onSnapshot, updateDoc } from 'firebase/firestore';
import { Button, CancelButton, ConfirmButton } from '../../components/Button';
import { AppDialog as Dialog } from '../../components/AppDialog';
import { Portal } from '../../components/Portal';
import { TextField } from '../../components/TextField';
import { SelectField } from '../../components/SelectField';
import { civilToday } from '../../domain/policy';
import { proposedCategory } from '../../domain/roomLedger';
import { categoryNameError, findCategoryByName, type Category } from '../../domain/category';
import { sharedBalances, sharedPolicy, type SharedEntryData, type SyncedSharedEntry } from '../../domain/sharedExpense';
import { currentOwner, getDatabase } from '../../services/firebase';
import { invitation, recoveryLink } from '../../services/roomInvitation';
import { forgetJoin, pendingJoin } from '../../services/roomSignIn';
import { activeFirebaseConfig } from '../../services/backendConfig';
import { cancel, offer, removeOriginalEntries, transferRoom } from '../../services/roomTransfer';
import { approve, changeEntry, decline, disconnectGuests, hostRoom, leave, revoke } from '../../services/rooms';
import { signInError } from '../session/signInError';
import { useI18n } from '../../i18n/I18nProvider';
import { spacing } from '../../theme/tokens';
import { FundField, noFund, type FundChoice } from '../funds/FundField';
import { RoomCreator, RoomInvite, useProfileName } from './RoomInvite';
import { SharedEntryEditor } from './SharedEntryEditor';
import { SettlementEditor } from './SettlementEditor';
import { SharedGroupDetail } from './SharedGroupDetail';
import { personTints } from '../../theme/palette';
import { PersonCircle } from './PersonTile';
import { PicturesContext } from './pictures';
import { pendingRequests, personName } from './sharedText';
import type { AccessRequest, Room, Rooms } from './useRooms';

const stack = { gap: spacing.md };
// The body of a panel, inside its edges.
const body = { gap: spacing.md, paddingHorizontal: spacing.xl, paddingVertical: spacing.sm };
const failed = 'Operazione non riuscita. Verifica accesso, connessione e dati aggiornati.';
type Props = { createCategory: (id: string, label: string) => Promise<void>; state: Rooms; categories: readonly Category[]; funds: readonly FundChoice[]; allFunds: readonly FundChoice[]; defaultFundId: string };
// Once used or given up, the invitation leaves the address: a reload must not propose it again.
const leaveInvitation = () => { if (invitation(location.href)) history.replaceState(history.state, '', '/'); };
// Why joining failed, in words: only bounded codes are shown, never the message of the SDK.
function joinError(reason: unknown): string {
  const code = (reason as { code?: unknown } | null)?.code;
  if (typeof code !== 'string') return failed;
  if (code.startsWith('auth/')) return signInError(code) ?? 'Accesso con Google non completato: la finestra è stata chiusa. Riprova.';
  if (code === 'permission-denied') return 'Richiesta rifiutata: il link è scaduto, sostituito o sospeso. Chiedi un nuovo link a chi ospita il gruppo.';
  if (code === 'unavailable') return 'Il progetto di chi ospita non risponde. Controlla la connessione e riprova.';
  return failed;
}
export function RoomPanel({ profile, saveProfile, state, categories, funds, allFunds, defaultFundId, createCategory }: Props & { profile: string; saveProfile: (name: string) => void }) {
  const { t, currency, formatAmount } = useI18n();
  const { colors } = useTheme();
  const [url, setUrl] = useState(() => pendingJoin()?.url ?? (invitation(location.href) ? location.href : ''));
  const [showJoin, setShowJoin] = useState(Boolean(url));
  const [creating, create] = useState(false);
  const [selected, select] = useState('');
  const [error, fail] = useState('');
  const joining = useProfileName(profile, saveProfile);
  const [purge, setPurge] = useState('');
  const [busy, wait] = useState(false);
  useEffect(() => {
    const receive = () => {
      if (invitation(location.href)) { setUrl(location.href); setShowJoin(true); }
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
  const input = invitation(url);
  const room = state.rooms[selected];
  return <View style={stack}>
    <Text variant="titleMedium">{t("Gruppi sincronizzati")}</Text>
    {Object.entries(state.redirects).map(([id, url]) => <View key={id} style={stack}>
      <Text>{t("Il gruppo è stato trasferito al progetto {p0}. Continua con lo stesso account Google.", { p0: invitation(url)!.config.projectId })}</Text>
      <Button mode="contained" disabled={busy} onPress={async () => {
        wait(true); fail('');
        try { await state.saveLink(url, '', id); } catch { fail(failed); } finally { wait(false); }
      }}>{t("Continua con Google")}</Button>
    </View>)}
    {Object.values(state.rooms).map(({ group, host, transfer, uid, requests }) => {
      const balance = sharedBalances(group, state.rooms[group.id]!.entries).get(group.self_id)!;
      return <View key={group.id} style={{ gap: spacing.xs }}>
        {transfer?.target === uid && <Text role="status">{t("Apri Accesso per gestire il trasferimento.")}</Text>}
        {!!requests?.length && <Text role="status" style={{ color: colors.primary, fontWeight: '600' }}>{pendingRequests(requests.length, t)}</Text>}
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
      {input && !input.recover && joining.field}
      {input && <Text>{t("L’accesso resta attivo su questo dispositivo finché non ti disconnetti o scade la sessione.")}</Text>}
      {input && input.currency !== currency && <Text accessibilityRole="alert">{t("La valuta del gruppo è diversa da quella del tuo archivio.")} ({input.currency})</Text>}
      <Button mode="contained" disabled={busy || !input || input.currency !== currency} loading={busy} onPress={async () => {
        const name = input?.recover ? '' : joining.confirm();
        if (name === null) return;
        await enter(url, name);
      }}>{input?.recover ? t("Continua con Google") : t("Accedi e chiedi accesso")}</Button>
      <Button disabled={busy} onPress={() => { leaveInvitation(); setShowJoin(false); }}>{t("Annulla")}</Button>
    </View>}
    {error && !creating && <Text accessibilityRole="alert">{t(error)}</Text>}
    {creating && <RoomCreator profile={profile} saveProfile={saveProfile} error={error || null} close={() => { create(false); fail(''); }}
      onSave={async (id, self, name, host) => {
        try { await hostRoom(getDatabase(), id, self, name, currency, host); select(id); return true; }
        catch { fail('Gruppo non creato. Controlla la connessione e che le regole Firebase siano aggiornate.'); return false; }
      }} />}
    {room && <RoomView createCategory={createCategory} key={selected} room={room} state={state} categories={categories} funds={funds} allFunds={allFunds} defaultFundId={defaultFundId} close={() => select('')} />}
  </View>;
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
    {manage && <Access requests={requests} state={state} room={room} close={() => setManage(false)} />}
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

type Account = { advanced: boolean; google?: string; uid: string; email: string; person: string };
function Access({ room, close, state, requests }: { requests: readonly AccessRequest[]; state: Rooms; room: Room; close: () => void }) {
  const { t, currency } = useI18n();
  const { db, group, host, uid } = room;
  const [working, setWorking] = useState(false);
  const [grants, setGrants] = useState<Account[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [message, show] = useState('');
  const [confirm, ask] = useState('');
  useEffect(() => {
    if (!host) return;
    const stops = ['members', 'grants'].map(path => onSnapshot(collection(db, 'rooms', group.id, path), snap => {
      const rows = snap.docs.map(row => ({ uid: row.id, google: row.data().google, advanced: row.data().advanced === true, email: String(row.data().email), person: String(row.data().person) }));
      if (path === 'members') { setAccounts(rows); setLoaded(true); } else setGrants(rows);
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
  const full = group.people.length >= sharedPolicy.maxPeople;
  const remove = (account: string) => <Button onPress={() => {
    if (confirm !== account) ask(account);
    else void act(() => host ? revoke(db, group.id, 'members', account) : leave(db, group.id, account, group.self_id));
  }}>{confirm === account ? t("Conferma") : host ? t("Revoca accesso") : t("Abbandona gruppo")}</Button>;
  return <Portal><Dialog visible onDismiss={close}>
    <Dialog.Title>{group.name}</Dialog.Title>
    <View style={body}>
      {host && requests.length > 0 && <View style={stack}>
        <Text variant="titleMedium">{t("Richieste di accesso")}</Text>
        <Text>{t("Chi approvi vedrà tutto il gruppo, comprese le spese già registrate. Controlla l’email: il nome lo sceglie chi chiede.")}</Text>
        {requests.map(({ uid: asking, email, name }) => <View key={asking}>
          <Text variant="titleSmall">{name}</Text>
          <Text selectable>{email}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
            <Button disabled={working || locked} accessibilityLabel={t("Rifiuta {p0}", { p0: email })} onPress={() => void act(() => decline(db, group.id, [asking]))}>{t("Rifiuta")}</Button>
            <ConfirmButton disabled={working || locked} accessibilityLabel={t("Approva {p0}", { p0: email })} onPress={() => void act(() => approve(db, group.id, asking))}>{t("Approva")}</ConfirmButton>
          </View>
        </View>)}
        {requests.length > 1 && <Button disabled={working} onPress={() => {
          if (confirm !== 'decline') ask('decline'); else void act(() => decline(db, group.id, requests.map(r => r.uid)));
        }}>{confirm === 'decline' ? t("Conferma") : t("Rifiuta tutte")}</Button>}
      </View>}
      {host && !locked && <RoomInvite room={room} full={full} disabled={working} act={act} />}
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
      {!locked && (host ? group.people.map((p, index) => {
        const tint = personTints[index % personTints.length]!;
        const member = accounts.find(a => a.person === p.id);
        const grant = grants.find(a => a.person === p.id);
        return <View key={p.id}><View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
            <PersonCircle small person={p.id} name={p.name} background={tint.background} label={tint.label} />
            <Text variant="titleMedium" style={{ flexShrink: 1 }}>{p.name}</Text></View>
          {grant ? <><Text selectable>{grant.email}</Text>
            <Button onPress={() => void act(() => navigator.clipboard.writeText(recoveryLink(group.id, p.id, currency)), "Link copiato.")}>{t("Copia link di recupero")}</Button>
            <Button onPress={() => confirm === grant.uid ? void act(() => revoke(db, group.id, 'grants', grant.uid)) : ask(grant.uid)}>
              {confirm === grant.uid ? t("Conferma") : t("Revoca accesso")}</Button></> :
          member ? <><Text selectable>{member.email}</Text>{move?.target !== member.uid && remove(member.uid)}
            {confirm === 'offer:' + member.uid && <Text>{t("Il nuovo proprietario riceverà lo storico, le email e gli identificativi Google dei membri autorizzati. Durante la copia le modifiche saranno sospese.")}</Text>}
            {!move && member.advanced && accounts.every(a => a.google) && <Button mode="outlined" disabled={working} onPress={() => {
              if (confirm !== 'offer:' + member.uid) ask('offer:' + member.uid);
              else void act(() => offer(db, group.id, currentOwner(), member.uid));
            }}>{confirm === 'offer:' + member.uid ? t("Conferma trasferimento a {p0}", { p0: p.name }) : t("Trasferisci proprietà")}</Button>}
            {member.google && <Button onPress={() => void act(() => navigator.clipboard.writeText(recoveryLink(group.id, p.id, currency)), "Link copiato.")}>{t("Copia link di recupero")}</Button>}
            {!member.advanced && <Text>{t("Per ospitare serve la modalità Avanzata.")}</Text>}</>
            : loaded && <Text>{t("Non ha più accesso. Se rientra con lo stesso account ritrova le sue quote.")}</Text>}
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
