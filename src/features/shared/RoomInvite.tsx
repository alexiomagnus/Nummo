import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { onSnapshot } from 'firebase/firestore';
import { ActionRow, ListGroup, PlainRow, RowBody } from '../../components/ActionList';
import { Button } from '../../components/Button';
import { SvgIcon, SvgImage, iconShapes } from '../../components/SvgIcon';
import { civilToday } from '../../domain/policy';
import { qrCode } from '../../domain/qr';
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

// True when it was done: the outcome is a notification.
export type Act = (action: () => Promise<unknown>, success?: string) => Promise<boolean>;
// The common invitation of a group, for its host only: whoever has it can ask, the host decides.
export function RoomInvite({ room, full, disabled, act }: { room: Room; full: boolean; disabled: boolean; act: Act }) {
  const { t, currency, formatDate } = useI18n();
  const { colors } = useTheme();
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

  const section = (children: ReactNode) => <ListGroup icon={iconShapes.scan} label={t("Invito")}>{children}</ListGroup>;
  if (failed) return section(<PlainRow icon={iconShapes.alert} tone="error" title={t("Gruppo non disponibile. Controlla la connessione, gli accessi e le regole Firebase.")} />);
  if (full) return section(<PlainRow icon={iconShapes.users} title={t("Il gruppo è al completo.")} />);
  if (invite === undefined) return null;
  if (!invite || !active) return section(<ActionRow icon={iconShapes.plus} title={t("Crea link di invito")} subtitle={invite ? t("Il link di invito è scaduto.") : t("Nessun invito attivo.")}
    disabled={disabled} onPress={() => void act(() => renewInvite(db, group.id))} />);
  const link = inviteLink(group.id, invite.code, currency);
  const canShare = 'share' in navigator;
  return section(<>
    <RowBody><View style={styles.invite}>
      <QrCode text={link} label={t("Codice QR dell’invito a {p0}", { p0: group.name })} />
      <Text variant="bodyMedium" style={[styles.center, { color: colors.onSurfaceVariant }]}>{t("Chi ha il link può solo chiedere di entrare. Decidi tu chi approvare. Vale fino al {p0}.", { p0: formatDate(civilToday(new Date(until))) })}</Text>
      <View style={styles.row}>
        <Button mode={canShare ? 'outlined' : 'contained'} style={styles.part} onPress={() => void act(() => navigator.clipboard.writeText(link), "Link copiato.")}
          icon={({ size, color }) => <SvgIcon shape={iconShapes.copy} size={size} color={color} />}>{t("Copia link")}</Button>
        {canShare && <Button mode="contained" style={styles.part} onPress={() => {
          // Closing the system sheet is not an error.
          navigator.share({ title: group.name, url: link }).catch(() => undefined);
        }} icon={({ size, color }) => <SvgIcon shape={iconShapes.upload} size={size} color={color} />}>{t("Condividi")}</Button>}
      </View>
    </View></RowBody>
    <ActionRow icon={iconShapes.rotateCcw} title={t("Nuovo link")} subtitle={t("Quello attuale smette di funzionare.")} arrow={false} disabled={disabled}
      onPress={() => void act(() => renewInvite(db, group.id), "Il link precedente non funziona più.")} />
    <ActionRow icon={iconShapes.lock} title={t("Sospendi inviti")} subtitle={t("Nessuno può chiedere di entrare finché non crei un altro link.")} arrow={false} disabled={disabled}
      onPress={() => void act(() => suspendInvite(db, group.id), "Inviti sospesi.")} />
  </>);
}

const styles = StyleSheet.create({
  // On wide panels the code, its text and the buttons stay together in the middle.
  invite: { alignSelf: 'center', width: '100%', maxWidth: 400, gap: spacing.lg },
  center: { textAlign: 'center' },
  qr: { alignSelf: 'center', borderRadius: radius.button, overflow: 'hidden' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  part: { flexGrow: 1 },
});
