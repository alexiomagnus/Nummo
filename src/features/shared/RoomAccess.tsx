import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { getAuth } from 'firebase/auth';
import { collection, doc, onSnapshot, updateDoc } from 'firebase/firestore';
import { DeleteBox, ListGrid, ListGroup, PlainRow, RowBody } from '../../components/ActionList';
import { AppDialog as Dialog } from '../../components/AppDialog';
import { Button, CancelButton, ConfirmButton } from '../../components/Button';
import { DeleteDialog } from '../../components/DeleteAction';
import { MoreMenu, type MoreAction } from '../../components/MoreMenu';
import { Portal } from '../../components/Portal';
import { useSnackbar } from '../../components/SnackbarHost';
import { iconShapes } from '../../components/SvgIcon';
import { sharedPolicy } from '../../domain/sharedExpense';
import { useI18n } from '../../i18n/I18nProvider';
import { activeFirebaseConfig } from '../../services/backendConfig';
import { currentOwner, getDatabase } from '../../services/firebase';
import { recoveryLink } from '../../services/roomInvitation';
import { cancel, offer, transferRoom } from '../../services/roomTransfer';
import { approve, decline, leave, revoke } from '../../services/rooms';
import { personTints } from '../../theme/palette';
import { spacing } from '../../theme/tokens';
import { PersonCircle } from './PersonTile';
import { RoomInvite, type Act } from './RoomInvite';
import type { AccessRequest, Room, Rooms } from './useRooms';

const failed = 'Operazione non riuscita. Verifica accesso, connessione e dati aggiornati.';
type Account = { advanced: boolean; google?: string; uid: string; email: string; person: string };
// What asks for a confirmation: the texts are ready, the action runs as it was when asked.
type Question = { icon: string; title: string; text: string; confirm: string; run: () => Promise<boolean> };

// "Partecipanti" for the host, "Accesso" for the others: who asks, the invitation, who is in and the way out, in the grouped rows of the app
// (1 January 2027, on request: loose texts and buttons did not say which person they belonged to).
export function RoomAccess({ room, close, state, requests }: { requests: readonly AccessRequest[]; state: Rooms; room: Room; close: () => void }) {
  const { t, currency } = useI18n();
  const { colors } = useTheme();
  const notify = useSnackbar();
  const { db, group, host, uid } = room;
  const [working, setWorking] = useState(false);
  const [grants, setGrants] = useState<Account[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [broken, setBroken] = useState(false);
  // Kept while the dialog leaves, so its texts do not vanish first.
  const [question, setQuestion] = useState<Question>();
  const [asking, setAsking] = useState(false);
  const [heir, setHeir] = useState<{ uid: string; name: string }>();
  const [offering, setOffering] = useState(false);
  useEffect(() => {
    if (!host) return;
    const stops = ['members', 'grants'].map(path => onSnapshot(collection(db, 'rooms', group.id, path), snap => {
      const rows = snap.docs.map(row => ({ uid: row.id, google: row.data().google, advanced: row.data().advanced === true, email: String(row.data().email), person: String(row.data().person) }));
      if (path === 'members') { setAccounts(rows); setLoaded(true); } else setGrants(rows);
    }, () => setBroken(true)));
    return () => stops.forEach(stop => stop());
  }, [db, group.id, host]);
  const act: Act = async (action, success) => {
    if (working) return false;
    setWorking(true);
    try { await action(); if (success) notify(success); return true; } catch { notify(failed, 'error'); return false; } finally { setWorking(false); }
  };
  const ask = (next: Question) => { setQuestion(next); setAsking(true); };
  const move = room.transfer;
  const recipient = move?.target === uid;
  const locked = move !== undefined && move.phase !== 'offer';
  const full = group.people.length >= sharedPolicy.maxPeople;
  const transferable = !move && accounts.every(a => a.google);
  const muted = { color: colors.onSurfaceVariant };

  const actionsFor = (person: string, name: string): MoreAction[] => {
    if (locked) return [];
    const grant = grants.find(a => a.person === person);
    const member = grant ? undefined : accounts.find(a => a.person === person);
    const account = grant ?? member;
    if (!account) return [];
    return [
      ...(grant || member?.google ? [{ icon: iconShapes.copy, label: t("Copia link di recupero"), onPress: () => void act(() => navigator.clipboard.writeText(recoveryLink(group.id, person, currency)), "Link copiato.") }] : []),
      ...(member?.advanced && transferable ? [{ icon: iconShapes.swap, label: t("Trasferisci proprietà"), disabled: working, onPress: () => { setHeir({ uid: member.uid, name }); setOffering(true); } }] : []),
      ...(grant || move?.target !== account.uid ? [{ icon: iconShapes.logout, label: t("Revoca accesso"), danger: true, disabled: working, onPress: () => ask({
        icon: iconShapes.logout, title: t("Revocare l’accesso a {p0}?", { p0: name }), text: t("Dopo la revoca restano le quote e i movimenti personali già sincronizzati."), confirm: t("Revoca accesso"),
        run: () => act(() => revoke(db, group.id, grant ? 'grants' : 'members', account.uid)),
      }) }] : []),
    ];
  };
  const notes = host ? [
    accounts.some(a => !a.google) && t("Prima del trasferimento, i membri con la versione precedente devono riaprire il gruppo e accedere con Google."),
    !move && accounts.length > 0 && accounts.every(a => !a.advanced) && t("Per ricevere la proprietà del gruppo un membro deve usare la modalità Avanzata."),
  ].filter((note): note is string => Boolean(note)) : [];

  return <Portal><Dialog visible onDismiss={close}>
    <Dialog.Title>{group.name}</Dialog.Title>
    <View style={styles.body}><ListGrid>
      {broken && <Text accessibilityRole="alert" style={{ color: colors.error }}>{t(failed)}</Text>}
      {host && requests.length > 0 && <ListGroup icon={iconShapes.bell} label={t("Richieste di accesso")} footer={<>
        <Text variant="bodySmall" style={[styles.note, muted]}>{t("Chi approvi vedrà tutto il gruppo, comprese le spese già registrate. Controlla l’email: il nome lo sceglie chi chiede.")}</Text>
        {requests.length > 1 && <Button disabled={working} onPress={() => ask({ icon: iconShapes.close, title: t("Rifiutare tutte le richieste?"), text: t("Chi ha un link valido può chiedere di nuovo."), confirm: t("Rifiuta tutte"),
          run: () => act(() => decline(db, group.id, requests.map(r => r.uid))) })}>{t("Rifiuta tutte")}</Button>}
      </>}>
        {requests.map(({ uid: from, email, name }, index) => {
          const tint = personTints[(group.people.length + index) % personTints.length]!;
          return <RowBody key={from}>
            <View style={styles.person}>
              <PersonCircle small name={name} background={tint.background} label={tint.label} />
              <View style={styles.texts}>
                <Text variant="titleMedium" style={styles.name}>{name}</Text>
                <Text variant="bodyMedium" selectable style={muted}>{email}</Text>
              </View>
            </View>
            <View style={styles.answers}>
              <CancelButton style={styles.answer} disabled={working || locked} accessibilityLabel={t("Rifiuta {p0}", { p0: email })} onPress={() => void act(() => decline(db, group.id, [from]))}>{t("Rifiuta")}</CancelButton>
              <ConfirmButton style={styles.answer} disabled={working || locked} accessibilityLabel={t("Approva {p0}", { p0: email })} onPress={() => void act(() => approve(db, group.id, from))}>{t("Approva")}</ConfirmButton>
            </View>
          </RowBody>;
        })}
      </ListGroup>}
      {move && <ListGroup icon={iconShapes.swap} label={t("Proprietà del gruppo")}>
        <RowBody>
          <Text>{recipient ? t("Ti è stata proposta la proprietà del gruppo.") : t("Trasferimento di proprietà in corso.")}</Text>
          {recipient && state.host && <Text variant="bodyMedium" style={muted}>{t("Usa in entrambi i progetti lo stesso account Google. L’annullamento può lasciare una copia incompleta nel progetto di destinazione.")}</Text>}
          {(host || recipient) && <View style={styles.answers}>
            {move.phase !== 'moved' && <CancelButton style={styles.answer} disabled={working} onPress={() => void act(() => cancel(db, group.id, move.attempt))}>
              {recipient && !locked ? t("Rifiuta") : t("Annulla trasferimento")}</CancelButton>}
            {recipient && state.host && <ConfirmButton style={styles.answer} disabled={working} loading={working} onPress={() => void act(async () => {
              const user = getAuth(db.app).currentUser;
              if (!user || !activeFirebaseConfig) throw Error();
              await transferRoom(db, group.id, move.attempt, getDatabase(), activeFirebaseConfig, user, currentOwner());
              close();
            })}>{move.phase === 'offer' ? t("Accetta e trasferisci") : t("Riprendi trasferimento")}</ConfirmButton>}
          </View>}
        </RowBody>
      </ListGroup>}
      {host && !locked && <RoomInvite room={room} full={full} disabled={working} act={act} />}
      {host && <ListGroup icon={iconShapes.users} label={t("Partecipanti")} footer={notes.map(note => <Text key={note} variant="bodySmall" style={[styles.note, muted]}>{note}</Text>)}>
        <PlainRow icon={iconShapes.user} leading={<PersonCircle small person={group.self_id} name={t("Tu")} background={colors.primary} label={colors.onPrimary} />} title={t("Tu")} subtitle={t("Ospiti tu")} />
        {group.people.map((p, index) => {
          const tint = personTints[index % personTints.length]!;
          const email = (grants.find(a => a.person === p.id) ?? accounts.find(a => a.person === p.id))?.email;
          const actions = actionsFor(p.id, p.name);
          return <PlainRow key={p.id} icon={iconShapes.user} leading={<PersonCircle small person={p.id} name={p.name} background={tint.background} label={tint.label} />} title={p.name}
            subtitle={email ?? (loaded ? t("Non ha più accesso. Se rientra con lo stesso account ritrova le sue quote.") : undefined)}
            trailing={actions.length > 0 && <MoreMenu title={p.name} label={t("Altre azioni per {p0}", { p0: p.name })} actions={actions} />} />;
        })}
      </ListGroup>}
      {host ? !move && <DeleteBox label={t("Chiudi gruppo")} disabled={working} onDelete={() => ask({ icon: iconShapes.lock, title: t("Chiudere il gruppo {p0}?", { p0: group.name }),
        text: t("La chiusura è definitiva. I dati restano nel progetto Firebase e il gruppo non sarà più accessibile dall’app."), confirm: t("Chiudi gruppo"),
        run: () => act(() => updateDoc(doc(db, 'rooms', group.id), { closed: true })) })} />
        : !locked && !recipient && <DeleteBox label={t("Abbandona gruppo")} disabled={working} onDelete={() => ask({ icon: iconShapes.logout, title: t("Abbandonare il gruppo {p0}?", { p0: group.name }),
          text: t("Restano le quote e i movimenti personali già sincronizzati."), confirm: t("Abbandona gruppo"), run: () => act(() => leave(db, group.id, uid, group.self_id)) })} />}
    </ListGrid>
    {question && <DeleteDialog visible={asking} name={group.name} icon={question.icon} title={question.title} description={question.text} confirmLabel={question.confirm}
      onDismiss={() => setAsking(false)} onConfirm={question.run} />}
    {heir && <Portal><Dialog variant="alert" visible={offering} onDismiss={() => { if (!working) setOffering(false); }}>
      <Dialog.Title>{t("Trasferire la proprietà a {p0}?", { p0: heir.name })}</Dialog.Title>
      <Dialog.Content><Text>{t("Il nuovo proprietario riceverà lo storico, le email e gli identificativi Google dei membri autorizzati. Durante la copia le modifiche saranno sospese.")}</Text></Dialog.Content>
      <Dialog.Actions>
        <Button disabled={working} onPress={() => setOffering(false)}>{t("Annulla")}</Button>
        <Button mode="contained" disabled={working} loading={working} onPress={async () => { if (await act(() => offer(db, group.id, currentOwner(), heir.uid))) setOffering(false); }}>{t("Trasferisci proprietà")}</Button>
      </Dialog.Actions>
    </Dialog></Portal>}
    </View>
  </Dialog></Portal>;
}

const styles = StyleSheet.create({
  // The body of a panel, inside its edges.
  body: { minHeight: 0, paddingHorizontal: spacing.xl, paddingTop: spacing.sm, paddingBottom: spacing.xl },
  note: { paddingHorizontal: spacing.lg },
  person: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  texts: { flex: 1, minWidth: 0, gap: 2 },
  name: { fontWeight: '600' },
  answers: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  answer: { flexGrow: 1 },
});
