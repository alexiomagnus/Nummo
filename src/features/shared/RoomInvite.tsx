import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { onSnapshot } from 'firebase/firestore';
import { ActionRow, ListGroup, PlainRow, RowBody, SectionLabel } from '../../components/ActionList';
import { Disclosure } from '../../components/Disclosure';
import { SwapBox } from '../../components/SwapBox';
import { SvgImage, iconShapes } from '../../components/SvgIcon';
import { civilToday } from '../../domain/policy';
import { qrCode } from '../../domain/qr';
import { useI18n } from '../../i18n/I18nProvider';
import { inviteLink } from '../../services/roomInvitation';
import { inviteDays, inviteRef, renewInvite, suspendInvite } from '../../services/rooms';
import { radius, spacing } from '../../theme/tokens';
import type { Room } from './useRooms';

const qrSize = 240;
// Always dark on white, with the empty border the readers need: in a dark theme too.
function QrCode({ text, label }: { text: string; label: string }) {
  const svg = useMemo(() => {
    const grid = qrCode(text);
    if (!grid) return null;
    const size = grid.length + 8;
    const path = grid.flatMap((row, y) => row.map((dark, x) => dark ? `M${x + 4} ${y + 4}h1v1h-1z` : '')).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${size}v${size}H0z"/><path fill="#000" d="${path}"/></svg>`;
  }, [text]);
  // A new link: its code surfaces on the same white.
  return svg && <View role="img" aria-label={label} style={styles.qr}><Disclosure key={text} open><SvgImage svg={svg} size={qrSize} /></Disclosure></View>;
}

// True when it was done: the outcome is a notification.
export type Act = (action: () => Promise<unknown>, success?: string) => Promise<boolean>;
// The common invitation of a group, for its host only: whoever has it can ask, the host decides.
export function RoomInvite({ room, full, act }: { room: Room; full: boolean; act: Act }) {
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

  // What each side showed last stays while it closes.
  const lastLink = useRef<{ code: string; until: number } | null>(null);
  const expired = useRef(false);
  if (active) lastLink.current = invite!; else if (invite !== undefined) expired.current = invite !== null;
  const section = (children: ReactNode) => <ListGroup icon={iconShapes.scan} label={t("Invito")}>{children}</ListGroup>;
  if (failed) return section(<PlainRow icon={iconShapes.alert} tone="error" title={t("Gruppo non disponibile. Controlla la connessione, gli accessi e le regole Firebase.")} />);
  if (full) return section(<PlainRow icon={iconShapes.users} title={t("Il gruppo è al completo.")} />);
  if (invite === undefined) return null;
  const shown = lastLink.current;
  const link = shown && inviteLink(group.id, shown.code, currency);
  // The row and the link take turns in one box (1 January 2027, on request). The rows are not dimmed while the server answers: a flash before the
  // movement, and `act` already ignores a second press. Every side is a group of cards of its own.
  return <View role="region" aria-label={t("Invito")} style={styles.section}>
    <SectionLabel icon={iconShapes.scan} label={t("Invito")} />
    <SwapBox second={active} first={<ListGroup>
        <ActionRow icon={iconShapes.plus} title={t("Crea link di invito")} subtitle={expired.current ? t("Il link di invito è scaduto.") : t("Nessun invito attivo.")} arrow={false}
          onPress={() => void act(() => renewInvite(db, group.id))} />
      </ListGroup>} other={link && <ListGroup>
        <RowBody><View style={styles.invite}>
          <QrCode text={link} label={t("Codice QR dell’invito a {p0}", { p0: group.name })} />
          <Text variant="bodyMedium" style={[styles.center, { color: colors.onSurfaceVariant }]}>{t("Chi ha il link può solo chiedere di entrare. Decidi tu chi approvare. Vale fino al {p0}.", { p0: formatDate(civilToday(new Date(shown.until))) })}</Text>
        </View></RowBody>
        <ActionRow icon={iconShapes.copy} title={t("Copia link")} subtitle={t("Da inviare a chi vuoi invitare.")} arrow={false}
          onPress={() => void act(() => navigator.clipboard.writeText(link), "Link copiato.")} />
        {'share' in navigator && <ActionRow icon={iconShapes.upload} title={t("Condividi")} subtitle={t("Con un’altra app.")} arrow={false} onPress={() => {
          // Closing the system sheet is not an error.
          navigator.share({ title: group.name, url: link }).catch(() => undefined);
        }} />}
        <ActionRow icon={iconShapes.rotateCcw} title={t("Nuovo link")} subtitle={t("Quello attuale smette di funzionare.")} arrow={false}
          onPress={() => void act(() => renewInvite(db, group.id), "Il link precedente non funziona più.")} />
        <ActionRow icon={iconShapes.lock} title={t("Sospendi inviti")} subtitle={t("Nessuno può chiedere di entrare finché non crei un altro link.")} arrow={false}
          onPress={() => void act(() => suspendInvite(db, group.id), "Inviti sospesi.")} />
      </ListGroup>} />
  </View>;
}

const styles = StyleSheet.create({
  // On wide panels the code and its text stay together in the middle.
  invite: { alignSelf: 'center', width: '100%', maxWidth: 400, gap: spacing.lg },
  center: { textAlign: 'center' },
  qr: { width: qrSize, height: qrSize, backgroundColor: '#fff', alignSelf: 'center', borderRadius: radius.button, overflow: 'hidden' },
  section: { minWidth: 0, gap: spacing.sm },
});
