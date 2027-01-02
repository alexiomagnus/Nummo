import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { HelperText, Text, useTheme } from 'react-native-paper';
import { ArchiveRow, CreateFirst, CreateRow } from '../../components/CreateItem';
import { Reveal } from '../../components/Reveal';
import { SnowPile } from '../../components/SnowPile';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import type { ExpenseRecord } from '../../domain/contract';
import { sortTrips, tripTotals, type SyncedTrip } from '../../domain/trip';
import { useI18n } from '../../i18n/I18nProvider';
import { glassSurface } from '../../theme/theme';
import { groupGap, radius, spacing } from '../../theme/tokens';
import { tripPlace, tripStatus, useMoney, useTripDates } from './tripText';

// "Viaggi" of the account menu: the trips, each with what it cost. A tap opens the trip.
export function TripsPage({ trips, expenses, today, ready, error, canWrite, onOpen, onNew }: {
  trips: readonly SyncedTrip[]; expenses: ReadonlyMap<string, readonly ExpenseRecord[]>; today: string; ready: boolean; error: string | null; canWrite: boolean;
  onOpen: (id: string) => void; onNew: () => void;
}) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const [showArchived, setShowArchived] = useState(false);
  const { active, archived } = useMemo(() => sortTrips(trips, today), [trips, today]);
  const countOf = (many: number) => many === 1 ? t("1 viaggio") : t("{p0} viaggi", { p0: many });
  const card = (trip: SyncedTrip, revealed = false) => <TripCard key={trip.id} revealed={revealed} trip={trip} expenses={expenses.get(trip.id) ?? none} today={today} onOpen={onOpen} />;
  return <View style={styles.root}>
    {error && <HelperText type="error" accessibilityRole="alert">{t(error)}</HelperText>}
    {ready && active.length === 0 && <CreateFirst icon={iconShapes.compass} title={trips.length === 0 ? t("Nessun viaggio") : t("Nessun viaggio attivo")} action={t("Nuovo viaggio")} disabled={!canWrite} onPress={onNew}
      text={t("Crea un viaggio con la sua valuta: in Nuova spesa scrivi quanto paghi sul posto e Nummo lo converte.")} />}
    {(ready ? trips.length > 0 : error) && <View><View role="list" accessibilityLabel={t("Viaggi")} style={styles.list}>
      {active.map((trip) => card(trip))}
      {(active.length > 0 || !ready) && <CreateRow label={t("Nuovo viaggio")} disabled={!canWrite} onPress={onNew} />}
      {archived.length > 0 && <ArchiveRow title={t("Archiviati")} text={countOf(archived.length)} open={showArchived} onPress={() => setShowArchived(!showArchived)} />}
      {showArchived && archived.map((trip) => card(trip, true))}
    </View>
      <SnowPile radius={radius.group} />
    </View>}
    {!canWrite && <Text variant="bodySmall" style={{ color: colors.onSurfaceVariant }}>{t("Le modifiche richiedono la connessione e dati sincronizzati.")}</Text>}
  </View>;
}

const none: readonly ExpenseRecord[] = [];

// The code of the country says where, the title is the name given by the user or the country (27 December, chosen among six drawings).
// A trip written before the list of countries has no code and keeps the compass.
// `revealed`: an archived one, which appears under its row.
function TripCard({ trip, expenses, today, revealed, onOpen }: { trip: SyncedTrip; revealed: boolean; expenses: readonly ExpenseRecord[]; today: string; onOpen: (id: string) => void }) {
  const { t, language, currency: home } = useI18n();
  const { colors } = useTheme();
  const money = useMoney(trip.currency, home);
  const when = useTripDates(today, true)(trip), status = tripStatus(trip, today, t);
  const totals = tripTotals(expenses, trip, home);
  const local = money.local(expenses.length ? totals.local : 0), converted = expenses.length && !money.same ? `→ ${money.home(totals.home)}` : null;
  const summary = [tripPlace(trip, language), when, status, expenses.length ? [local, converted].filter(Boolean).join(' ') : t("Nessuna spesa")].filter(Boolean).join(', ');
  const muted = { color: colors.onSurfaceVariant };
  const Box = revealed ? Reveal : View;
  return <Box role="listitem" {...{ dataSet: { glassItem: 'true' } }} style={[styles.card, glassSurface(colors)]}>
    <StateLayerPressable layerColor={colors.onSurface} accessibilityRole="button" onPress={() => onOpen(trip.id)} accessibilityLabel={t("Apri i dettagli di {p0}, {p1}", { p0: trip.name, p1: summary })} style={styles.press}>
      <View style={[styles.tile, { backgroundColor: colors.secondaryContainer }]}>{trip.country
        ? <Text variant="titleMedium" maxFontSizeMultiplier={1.2} style={[styles.code, { color: colors.onSecondaryContainer }]}>{trip.country}</Text>
        : <SvgIcon shape={iconShapes.compass} size={24} color={colors.onSecondaryContainer} />}</View>
      {/* A long amount goes under the texts instead of squeezing them. */}
      <View style={styles.body}>
        <View style={styles.words}>
          <Text variant="titleMedium" numberOfLines={2}>{trip.name}</Text>
          <Text variant="bodySmall" style={muted}>{when}</Text>
          <Text variant="bodySmall" style={muted}>{status}</Text>
        </View>
        <View style={styles.amounts}>
          <Text variant="titleMedium" style={expenses.length ? styles.spent : [styles.nothing, muted]}>{local}</Text>
          {converted && <Text variant="bodySmall" style={[styles.nothing, muted]}>{converted}</Text>}
        </View>
      </View>
      <SvgIcon shape={iconShapes.chevronRight} size={24} color={colors.onSurfaceVariant} />
    </StateLayerPressable>
  </Box>;
}

// The trips under way, inside the summary of Uscite: between the total of the month, which they are part of, and the search (27 December,
// chosen among six drawings). A row each up to `maxRows`; more are one row that opens the list, so the search never goes far down.
const maxRows = 2;
export function TripRows({ trips, expenses, today, onOpen, onOpenAll }: { trips: readonly SyncedTrip[]; expenses: ReadonlyMap<string, readonly ExpenseRecord[]>; today: string;
  onOpen: (id: string) => void; onOpenAll: () => void }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  if (trips.length <= maxRows) return <>{trips.map((trip) => <TripRow key={trip.id} trip={trip} expenses={expenses.get(trip.id) ?? none} today={today} onOpen={onOpen} />)}</>;
  const title = t("{p0} viaggi in corso", { p0: trips.length }), names = trips.map((trip) => trip.name).join(', ');
  return <View style={[styles.part, glassSurface(colors)]}>
    <StateLayerPressable layerColor={colors.onSurface} accessibilityRole="button" onPress={onOpenAll} accessibilityLabel={`${title}: ${names}`} style={styles.row}>
      <SvgIcon shape={iconShapes.compass} size={24} color={colors.primary} />
      <View style={styles.text}>
        <Text variant="titleSmall">{title}</Text>
        <Text variant="bodySmall" numberOfLines={1} style={{ color: colors.onSurfaceVariant }}>{names}</Text>
      </View>
      <SvgIcon shape={iconShapes.chevronRight} size={20} color={colors.onSurfaceVariant} />
    </StateLayerPressable>
  </View>;
}
function TripRow({ trip, expenses, today, onOpen }: { trip: SyncedTrip; expenses: readonly ExpenseRecord[]; today: string; onOpen: (id: string) => void }) {
  const { t, currency: home } = useI18n();
  const { colors } = useTheme();
  const money = useMoney(trip.currency, home);
  const status = tripStatus(trip, today, t), spent = expenses.length ? money.local(tripTotals(expenses, trip, home).local) : null;
  return <View style={[styles.part, glassSurface(colors)]}>
    <StateLayerPressable layerColor={colors.onSurface} accessibilityRole="button" onPress={() => onOpen(trip.id)}
      accessibilityLabel={t("Apri i dettagli di {p0}, {p1}", { p0: trip.name, p1: [spent, status].filter(Boolean).join(' · ') })} style={styles.row}>
      <SvgIcon shape={iconShapes.compass} size={24} color={colors.primary} />
      <View style={styles.text}>
        <Text variant="titleSmall" numberOfLines={1}>{trip.name}</Text>
        <Text variant="bodySmall" style={{ color: colors.onSurfaceVariant }}>{status}</Text>
      </View>
      {spent && <Text variant="titleMedium" style={[styles.spent, { color: colors.primary }]}>{spent}</Text>}
      <SvgIcon shape={iconShapes.chevronRight} size={20} color={colors.onSurfaceVariant} />
    </StateLayerPressable>
  </View>;
}

const styles = StyleSheet.create({
  root: { gap: spacing.lg },
  list: { gap: groupGap },
  card: { borderRadius: radius.group, overflow: 'hidden' },
  press: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg },
  tile: { width: 44, height: 44, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  code: { fontWeight: '700' },
  body: { flex: 1, minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: spacing.md, rowGap: spacing.xs },
  words: { flexGrow: 1, flexShrink: 1, flexBasis: 120, minWidth: 0, gap: 2 },
  amounts: { alignItems: 'flex-end', marginLeft: 'auto' },
  nothing: { fontWeight: '400', fontVariant: ['tabular-nums'] },
  text: { flex: 1, minWidth: 0, gap: 2 },
  spent: { fontWeight: '600', fontVariant: ['tabular-nums'] },
  part: { borderRadius: radius.groupInner, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 60, paddingLeft: spacing.lg, paddingRight: spacing.md, paddingVertical: spacing.sm },
});
