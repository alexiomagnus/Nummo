import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { HelperText, Text } from 'react-native-paper';
import { onSnapshot } from 'firebase/firestore';
import { AppDialog as Dialog } from '../../components/AppDialog';
import { Button, CancelButton, ConfirmButton, dialogActionsRow } from '../../components/Button';
import { Portal } from '../../components/Portal';
import { SvgImage } from '../../components/SvgIcon';
import { TextField } from '../../components/TextField';
import { normalizeCategoryName } from '../../domain/category';
import { civilToday, clipToLength } from '../../domain/policy';
import { qrCode } from '../../domain/qr';
import { sharedNameError, sharedPolicy } from '../../domain/sharedExpense';
import { useI18n } from '../../i18n/I18nProvider';
import { inviteLink } from '../../services/roomInvitation';
import { inviteDays, inviteRef, renewInvite, suspendInvite } from '../../services/rooms';
import { radius, spacing } from '../../theme/tokens';
import type { Room } from './useRooms';

// Always dark on white, with the empty border the readers need: in a dark theme too.
function QrCode({ text, label }: { text: string; label: string }) {
  const svg = useMemo(() => {
    const grid = qrCode(text);
    if (!grid) return null;
    const size = grid.length + 8;
    const path = grid.flatMap((row, y) => row.map((dark, x) => dark ? `M${x + 4} ${y + 4}h1v1h-1z` : '')).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${size}v${size}H0z"/><path fill="#000" d="${path}"/></svg>`;
  }, [text]);
  return svg && <View role="img" aria-label={label} style={styles.qr}><SvgImage svg={svg} size={240} /></View>;
}

type Act = (action: () => Promise<void>, success?: string) => Promise<void>;
// The common invitation of a group, for its host only: whoever has it can ask, the host decides.
export function RoomInvite({ room, full, disabled, act }: { room: Room; full: boolean; disabled: boolean; act: Act }) {
  const { t, currency, formatDate } = useI18n();
  const { db, group } = room;
  // Undefined until the server answers.
  const [invite, setInvite] = useState<{ code: string; until: number } | null>();
  const [failed, fail] = useState(false);
  const [now, setNow] = useState(Date.now);
  useEffect(() => onSnapshot(inviteRef(db, group.id), snap => {
    const data = snap.data({ serverTimestamps: 'estimate' });
    setNow(Date.now());
    setInvite(data ? { code: data.code, until: data.created_at.toMillis() + inviteDays * 86_400_000 } : null);
  }, () => fail(true)), [db, group.id]);
  const until = invite?.until ?? 0;
  const active = until > now;
  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => setNow(Date.now()), until - Date.now() + 1000);
    return () => clearTimeout(timer);
  }, [active, until]);

  if (failed) return <Text accessibilityRole="alert">{t("Gruppo non disponibile. Controlla la connessione, gli accessi e le regole Firebase.")}</Text>;
  if (full) return <Text>{t("Il gruppo è al completo.")}</Text>;
  if (invite === undefined) return null;
  if (!invite || !active) return <View style={styles.stack}>
    <Text>{invite ? t("Il link di invito è scaduto.") : t("Nessun invito attivo.")}</Text>
    <Button mode="contained" disabled={disabled} onPress={() => void act(() => renewInvite(db, group.id))}>{t("Crea link di invito")}</Button>
  </View>;
  const link = inviteLink(group.id, invite.code, currency);
  return <View style={styles.stack}>
    <QrCode text={link} label={t("Codice QR dell’invito a {p0}", { p0: group.name })} />
    <Text style={styles.center}>{t("Chi ha il link può solo chiedere di entrare. Decidi tu chi approvare. Vale fino al {p0}.", { p0: formatDate(civilToday(new Date(until))) })}</Text>
    <View style={styles.row}>
      {'share' in navigator && <Button mode="contained" style={styles.part} onPress={() => {
        // Closing the system sheet is not an error.
        navigator.share({ title: group.name, url: link }).catch(() => undefined);
      }}>{t("Condividi")}</Button>}
      <Button mode="outlined" style={styles.part} onPress={() => void act(() => navigator.clipboard.writeText(link), "Link copiato.")}>{t("Copia link")}</Button>
    </View>
    <View style={styles.row}>
      <Button style={styles.part} disabled={disabled} onPress={() => void act(() => renewInvite(db, group.id), "Il link precedente non funziona più.")}>{t("Nuovo link")}</Button>
      <Button style={styles.part} disabled={disabled} onPress={() => void act(() => suspendInvite(db, group.id), "Inviti sospesi.")}>{t("Sospendi inviti")}</Button>
    </View>
  </View>;
}

// The name the others will see: the one of the profile, asked for only while that is empty and then kept there.
export function useProfileName(profile: string, save: (name: string) => void) {
  const { t } = useI18n();
  const saved = normalizeCategoryName(profile);
  const [typed, type] = useState('');
  // What is typed keeps the field in place once the profile is saved.
  const ask = saved === '' || typed !== '';
  const [error, setError] = useState<string | null>(null);
  const field = ask ? <View>
    <TextField label={t("Il tuo nome")} value={typed} error={Boolean(error)} onChangeText={(value) => { type(clipToLength(value, sharedPolicy.maxNameLength)); setError(null); }} />
    <HelperText type={error ? 'error' : 'info'} accessibilityRole={error ? 'alert' : undefined}>{error ? t(error) : t("Lo vedranno gli altri membri, con l’immagine del tuo profilo. Li cambi dalle Impostazioni.")}</HelperText>
  </View> : <Text>{t("Gli altri ti vedranno come {p0}, con l’immagine del tuo profilo.", { p0: saved })}</Text>;
  // Null: something to correct, shown under the field.
  const confirm = (): string | null => {
    const name = ask ? normalizeCategoryName(typed) : saved;
    const problem = sharedNameError(name);
    setError(problem);
    if (problem) return null;
    if (ask) save(name);
    return name;
  };
  return { field, confirm, dirty: typed !== '' };
}

// A synced group starts from its name and its host: the others come in by invitation.
export function RoomCreator({ profile, saveProfile, error, onSave, close }: {
  profile: string; saveProfile: (name: string) => void; error: string | null;
  onSave: (id: string, self: string, name: string, host: string) => Promise<boolean>; close: () => void;
}) {
  const { t } = useI18n();
  const [ids] = useState(() => ({ group: crypto.randomUUID(), self: crypto.randomUUID() }));
  const [name, setName] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const host = useProfileName(profile, saveProfile);
  const save = async () => {
    const invalid = sharedNameError(name);
    setProblem(invalid);
    const who = host.confirm();
    if (busy || invalid || !who) return;
    setBusy(true);
    try { if (await onSave(ids.group, ids.self, normalizeCategoryName(name), who)) close(); } finally { setBusy(false); }
  };
  return <Portal><Dialog visible focusTextEntry="touch" unsaved={!busy && (name !== '' || host.dirty)} onDismiss={() => { if (!busy) close(); }}>
    <Dialog.Title>{t("Nuovo gruppo sincronizzato")}</Dialog.Title>
    <View style={styles.form}>
      <View>
        <TextField label={t("Nome del gruppo")} accessibilityLabel={t("Nome del gruppo, obbligatorio")} value={name} disabled={busy} error={Boolean(problem)}
          onChangeText={(value) => { setName(clipToLength(value, sharedPolicy.maxNameLength)); setProblem(null); }} onSubmitEditing={() => void save()} />
        {problem && <HelperText type="error" accessibilityRole="alert">{t(problem)}</HelperText>}
      </View>
      {host.field}
      <Text>{t("Dopo averlo creato inviti gli altri con un link o un codice QR.")}</Text>
      {error && <HelperText type="error" accessibilityRole="alert">{t(error)}</HelperText>}
    </View>
    <Dialog.Actions style={dialogActionsRow}>
      <CancelButton disabled={busy} onPress={close}>{t("Annulla")}</CancelButton>
      <ConfirmButton disabled={busy} loading={busy} onPress={() => void save()}>{t("Crea")}</ConfirmButton>
    </Dialog.Actions>
  </Dialog></Portal>;
}

const styles = StyleSheet.create({
  stack: { gap: spacing.md },
  form: { minHeight: 0, paddingHorizontal: spacing.xl, paddingVertical: spacing.sm, gap: spacing.lg },
  center: { textAlign: 'center' },
  qr: { alignSelf: 'center', borderRadius: radius.button, overflow: 'hidden' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  part: { flexGrow: 1 },
});
