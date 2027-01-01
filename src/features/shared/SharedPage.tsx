import { memo, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { HelperText, Text, useTheme } from 'react-native-paper';
import { AddCard } from '../../components/AddCard';
import { Button } from '../../components/Button';
import { EmptyNote } from '../../components/EmptyNote';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { SnowPile } from '../../components/SnowPile';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { sharedBalances, sortSharedGroups, type SharedEntry, type SyncedSharedGroup } from '../../domain/sharedExpense';
import { useI18n } from '../../i18n/I18nProvider';
import { glassSurface } from '../../theme/theme';
import { groupGap, radius, spacing } from '../../theme/tokens';
import { SyncedBadge } from './SyncedBadge';
import { pendingRequests } from './sharedText';
import type { Room } from './useRooms';

type Card = { group: SyncedSharedGroup; entries: readonly SharedEntry[]; room?: Room };

// "Condivise", the third view of Uscite: the groups, each with what the owner is owed or owes in it. A tap opens the group.
// Personal and synced groups are one list, told apart by a badge (1 January 2027, on request): one "Nuovo gruppo" creates either.
export const SharedPage = memo(function SharedPage({ rooms, groups, entries, ready, error, canWrite, onOpen, onOpenRoom, onNew, onJoin }: {
  rooms: Readonly<Record<string, Room>>; groups: readonly SyncedSharedGroup[]; entries: readonly SharedEntry[]; ready: boolean; error: string | null; canWrite: boolean;
  onOpen: (id: string) => void; onOpenRoom: (id: string) => void; onNew: () => void; onJoin: () => void;
}) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const cards = useMemo(() => {
    const byId = new Map<string, Card>([...groups.map((group): [string, Card] => [group.id, { group, entries }]),
      ...Object.values(rooms).map((room): [string, Card] => [room.group.id, { group: room.group, entries: room.entries, room }])]);
    return sortSharedGroups([...byId.values()].map(({ group }) => group)).map(({ id }) => byId.get(id)!);
  }, [groups, entries, rooms]);
  return <View style={styles.root}>
    {error && <HelperText type="error" accessibilityRole="alert">{t(error)}</HelperText>}
    {ready && cards.length === 0 && <EmptyNote icon={iconShapes.users} title={t("Nessun gruppo")}
      text={t("Crea un gruppo con coinquilini o amici, dividi le spese e vedi chi deve quanto a chi.")} />}
    {(ready || error || cards.length > 0) && <View><View role="list" accessibilityLabel={t("Gruppi")} style={styles.list}>
      {cards.map((card) => <GroupCard key={card.group.id} {...card} onOpen={card.room ? onOpenRoom : onOpen} />)}
      <AddCard label={t("Nuovo gruppo")} disabled={!canWrite} onPress={onNew} />
    </View>
      {/* On the first card of the page, "Nuovo gruppo" when there is no other. */}
      <SnowPile radius={radius.group} />
    </View>}
    <Button style={styles.join} onPress={onJoin} icon={({ size, color }) => <SvgIcon shape={iconShapes.link} size={size} color={color} />}>{t("Partecipa con un link")}</Button>
    {!canWrite && <Text variant="bodySmall" style={{ color: colors.onSurfaceVariant }}>{t("Le modifiche richiedono la connessione e dati sincronizzati.")}</Text>}
  </View>;
});

function GroupCard({ group, entries, room, onOpen }: Card & { onOpen: (id: string) => void }) {
  const { t, formatAmount } = useI18n();
  const { colors } = useTheme();
  const balance = sharedBalances(group, entries).get(group.self_id) ?? 0;
  const status = balance > 0 ? t("Devi ricevere {p0}", { p0: formatAmount(balance) }) : balance < 0 ? t("Devi dare {p0}", { p0: formatAmount(-balance) }) : t("Sei in pari");
  const notes = [...(room?.requests?.length ? [pendingRequests(room.requests.length, t)] : []),
    ...(room?.transfer?.target === room?.uid && room ? [t("Apri Accesso per gestire il trasferimento.")] : [])];
  return <View role="listitem" {...{ dataSet: { glassItem: 'true' } }} style={[styles.card, glassSurface(colors)]}>
    <StateLayerPressable layerColor={colors.onSurface} accessibilityRole="button" aria-haspopup="dialog" onPress={() => onOpen(group.id)}
      accessibilityLabel={t("Apri i dettagli di {p0}, {p1}", { p0: group.name, p1: [...(room ? [t("Sincronizzato")] : []), status, ...notes].join(', ') })} style={styles.press}>
      <View style={[styles.tile, { backgroundColor: colors.secondaryContainer }]}><SvgIcon shape={iconShapes.users} size={24} color={colors.onSecondaryContainer} /></View>
      <View style={styles.text}>
        <View style={styles.name}>
          <Text variant="titleMedium" numberOfLines={2} style={styles.title}>{group.name}</Text>
          {room && <SyncedBadge />}
        </View>
        <Text variant="bodySmall" numberOfLines={1} style={{ color: colors.onSurfaceVariant }}>{group.people.map((p) => p.name).join(', ') || t("Per ora ci sei solo tu")}</Text>
        <Text variant="bodyMedium" style={{ color: balance === 0 ? colors.onSurfaceVariant : colors.primary, fontWeight: '600' }}>{status}</Text>
        {notes.map((note) => <Text key={note} variant="bodyMedium" role="status" style={{ color: colors.primary, fontWeight: '600' }}>{note}</Text>)}
      </View>
      <SvgIcon shape={iconShapes.chevronRight} size={24} color={colors.onSurfaceVariant} />
    </StateLayerPressable>
  </View>;
}

const styles = StyleSheet.create({
  root: { gap: spacing.lg },
  list: { gap: groupGap },
  card: { borderRadius: radius.group, overflow: 'hidden' },
  press: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg },
  tile: { width: 44, height: 44, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, minWidth: 0, gap: 2 },
  // The badge goes under a name that leaves it no room.
  name: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: spacing.sm, rowGap: 2 },
  title: { flexShrink: 1, minWidth: 0 },
  join: { alignSelf: 'center' },
});
