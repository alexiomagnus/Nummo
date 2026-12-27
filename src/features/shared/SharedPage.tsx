import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { HelperText, Text, useTheme } from 'react-native-paper';
import { AddCard } from '../../components/AddCard';
import { EmptyNote } from '../../components/EmptyNote';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { SnowPile } from '../../components/SnowPile';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { sharedBalances, type SharedEntry, type SyncedSharedGroup } from '../../domain/sharedExpense';
import { useI18n } from '../../i18n/I18nProvider';
import { glassSurface } from '../../theme/theme';
import { groupGap, radius, spacing } from '../../theme/tokens';

// "Condivise", the third view of Uscite: the groups, each with what the owner is owed or owes in it. A tap opens the group.
export const SharedPage = memo(function SharedPage({ hasRooms, groups, entries, ready, error, canWrite, onOpen, onNew }: {
  hasRooms?: boolean; groups: readonly SyncedSharedGroup[]; entries: readonly SharedEntry[]; ready: boolean; error: string | null; canWrite: boolean;
  onOpen: (id: string) => void; onNew: () => void;
}) {
  const { t } = useI18n();
  const { colors } = useTheme();
  return <View style={styles.root}>
    {error && <HelperText type="error" accessibilityRole="alert">{t(error)}</HelperText>}
    {ready && !hasRooms && groups.length === 0 && <EmptyNote icon={iconShapes.users} title={t("Nessun gruppo")}
      text={t("Crea un gruppo con coinquilini o amici, dividi le spese e vedi chi deve quanto a chi.")} />}
    {(ready || error) && <View><View role="list" accessibilityLabel={t("Gruppi")} style={styles.list}>
      {groups.map((group) => <GroupCard key={group.id} group={group} entries={entries} onOpen={onOpen} />)}
      <AddCard label={t("Nuovo gruppo")} disabled={!canWrite} onPress={onNew} />
    </View>
      {/* On the first card of the page, "Nuovo gruppo" when there is no other. */}
      <SnowPile radius={radius.group} />
    </View>}
    {!canWrite && <Text variant="bodySmall" style={{ color: colors.onSurfaceVariant }}>{t("Le modifiche richiedono la connessione e dati sincronizzati.")}</Text>}
  </View>;
});

function GroupCard({ group, entries, onOpen }: { group: SyncedSharedGroup; entries: readonly SharedEntry[]; onOpen: (id: string) => void }) {
  const { t, formatAmount } = useI18n();
  const { colors } = useTheme();
  const balance = sharedBalances(group, entries).get(group.self_id) ?? 0;
  const status = balance > 0 ? t("Devi ricevere {p0}", { p0: formatAmount(balance) }) : balance < 0 ? t("Devi dare {p0}", { p0: formatAmount(-balance) }) : t("Sei in pari");
  return <View role="listitem" {...{ dataSet: { glassItem: 'true' } }} style={[styles.card, glassSurface(colors)]}>
    <StateLayerPressable layerColor={colors.onSurface} accessibilityRole="button" aria-haspopup="dialog" onPress={() => onOpen(group.id)}
      accessibilityLabel={t("Apri i dettagli di {p0}, {p1}", { p0: group.name, p1: status })} style={styles.press}>
      <View style={[styles.tile, { backgroundColor: colors.secondaryContainer }]}><SvgIcon shape={iconShapes.users} size={24} color={colors.onSecondaryContainer} /></View>
      <View style={styles.text}>
        <Text variant="titleMedium" numberOfLines={2}>{group.name}</Text>
        <Text variant="bodySmall" numberOfLines={1} style={{ color: colors.onSurfaceVariant }}>{group.people.map((p) => p.name).join(', ')}</Text>
        <Text variant="bodyMedium" style={{ color: balance === 0 ? colors.onSurfaceVariant : colors.primary, fontWeight: '600' }}>{status}</Text>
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
});
