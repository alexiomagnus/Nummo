import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { IconButton, Text, useTheme, type MD3Theme } from 'react-native-paper';
import { Button } from '../../components/Button';
import { ActionRow, ListGroup, OptionRow, RowBody, RowDivider, ToggleRow } from '../../components/ActionList';
import { SegmentedButtons } from '../../components/SegmentedButtons';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { useSnackbar } from '../../components/SnackbarHost';
import type { Category } from '../../domain/category';
import type { Fund } from '../../domain/funds';
import { notificationFrequencies, notificationFrequencyLabels, reminderHourRange, reminderPresets, type NotificationFrequency } from '../../domain/notifications';
import { civilToday } from '../../domain/policy';
import { MenuSelect } from '../../components/MenuSelect';
import { useI18n } from '../../i18n/I18nProvider';
import { formatCivilRange } from '../../i18n/translate';
import { formatHour, type TimeFormat } from '../../domain/timeFormat';
import { autoTimeZone, timeZoneCity } from '../../domain/timeZones';
import { deviceTimeZone } from '../../domain/pushSchedule';
import { androidNotifications } from '../../services/androidApp';
import type { OpenedNotification } from '../../services/pushNotifications';
import { groupGap, layout, radius, spacing } from '../../theme/tokens';
import { categoryPresentation } from '../dashboard/categoryPresentation';
import { chartColorsOf, seriesColor } from '../dashboard/charts';
import { seriesLabel } from '../dashboard/seriesLabel';
import { TransactionDetails, type TransactionActions } from '../dashboard/TransactionDetails';
import type { Notifications } from './useNotifications';
import { pushBlocked, pushFailed } from './pushMessage';
import type { PushState } from './usePushNotifications';

const icon = (shape: string) => ({ size, color }: { size: number; color: string }) => <SvgIcon shape={shape} size={size} color={color} />;

// Test buttons ("Invia notifica di prova", "Prova con Nummo chiusa"): hidden since 21 November on request, kept for
// debugging. Set to true to show them again; the hook (localTest/remoteTest), the service API /v1/test and the
// translations are unchanged.
const pushTests: boolean = false;

// System notifications of this browser: shown only when they are off, blocked or in trouble, with the actions that make sense in that state.
function SystemNotifications({ push }: { push: PushState }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const notify = useSnackbar();
  const [waiting, setWaiting] = useState(false);
  const muted = { color: colors.onSurfaceVariant };
  const { support, status, failure, busy } = push;
  const line = (text: string, error = false) => <Text variant="bodyMedium" style={error ? { color: colors.error } : muted}>{text}</Text>;
  const remote = async (delay: number) => {
    const result = await push.remoteTest(delay);
    if (result === 'ok' && delay > 0) setWaiting(true);
    else if (result === 'ok') notify(t("Notifica push inviata."));
    else notify(result === 'rate' ? t("Attendi qualche secondo prima di un'altra prova.")
      : result === 'gone' ? t("Questo dispositivo non è più iscritto: riattiva le notifiche di sistema.") : t("Il servizio delle notifiche non risponde. Riprova più tardi."), 'error');
  };
  let body;
  // Android app: blocked in Android's settings, which the app can open (services/androidApp.ts).
  const android = androidNotifications();
  const blocked = pushBlocked(support, status, android !== undefined);
  const failed = pushFailed(failure);
  if (blocked) {
    body = android && status === 'denied' ? <>
      {line(t(blocked))}
      <View style={styles.actions}>
        <Button mode="contained-tonal" style={styles.pill} icon={icon(iconShapes.bell)} onPress={() => android.openNotificationSettings()}>{t("Apri le impostazioni")}</Button>
      </View>
    </> : line(t(blocked));
  }
  else if (status === null) body = line(t("Controllo in corso…"));
  else if (status === 'off') body = <>
    {line(t("Spente su questo dispositivo. Attivale per ricevere promemoria e riepiloghi."))}
    {failed && line(t(failed), true)}
    <View style={styles.actions}>
      <Button mode="contained-tonal" style={styles.pill} icon={icon(iconShapes.bell)} loading={busy} disabled={busy} onPress={() => void push.enable()}>{t("Attiva notifiche di sistema")}</Button>
    </View>
  </>;
  // Everything works: nothing to say or to do here, so no section (24 December, on request).
  else if (!failure && !pushTests) return null;
  else body = <>
    {failure && line(t("Il servizio delle notifiche non risponde: gli orari dei promemoria verranno aggiornati più tardi."), true)}
    {pushTests && <View style={styles.actions}>
      <Button mode="contained-tonal" disabled={busy} onPress={() => void push.localTest().then((ok) => { if (!ok) notify(t("Impossibile mostrare la notifica di prova."), 'error'); })}>{t("Invia notifica di prova")}</Button>
      <Button mode="outlined" disabled={busy} onPress={() => void remote(30)}>{t("Prova con Nummo chiusa")}</Button>
    </View>}
    {pushTests && waiting && line(t("Chiudi Nummo ora: entro circa un minuto arriverà una notifica push dal servizio. Se arriva, le notifiche funzionano anche ad app chiusa."))}
  </>;
  return (
    <ListGroup icon={iconShapes.bell} label={t("Notifiche di sistema")}>
      <RowBody>{body}</RowBody>
    </ListGroup>
  );
}

// Rows of the summary: beyond these the smaller categories go together in "Altre categorie".
const summaryCategoryLimit = 5;

// The summary of the period of a tapped notification, computed now from the data on screen (2 January 2027, on request, chosen among six
// drawings): the total, a bar split by category in the colours of Analisi with the amounts under it, and the expenses themselves.
function OpenedSummary({ notifications, from, to, categories, funds, actions, onClose }: { notifications: Notifications; from: string; to: string;
  categories: readonly Category[]; funds: readonly Fund[]; actions: TransactionActions; onClose: () => void }) {
  const { t, language, formatAmount } = useI18n();
  const theme = useTheme<MD3Theme>();
  const [listed, setListed] = useState(false);
  const muted = { color: theme.colors.onSurfaceVariant };
  const { summaryOf, closeSummary } = notifications;
  const summary = useMemo(() => summaryOf({ from, to }), [summaryOf, from, to]);
  const { series } = useMemo(() => categoryPresentation(summary, summaryCategoryLimit).data, [summary]);
  const chart = chartColorsOf(theme);
  const { total, count, items } = summary;
  // The year only when it is not the current one.
  const dates = formatCivilRange(from, to, language, to.slice(0, 4) !== civilToday().slice(0, 4));
  // Seen: not offered again as an in-app notice.
  useEffect(() => { closeSummary({ from, to }); }, [from, to]);
  return <>
    <ListGroup icon={iconShapes.chart} label={t("Riepilogo spese")}>
      <RowBody>
        <View style={styles.summaryHead}>
          <Text variant="bodyMedium" style={[styles.summaryText, muted]}>{dates}</Text>
          <IconButton size={22} style={styles.summaryClose} accessibilityLabel={t("Chiudi")} onPress={onClose}
            icon={({ size }) => <SvgIcon shape={iconShapes.close} size={size} color={theme.colors.onSurfaceVariant} />} />
        </View>
        {count === 0 ? <Text variant="bodyLarge">{t("Nessuna spesa in questo periodo.")}</Text> : <>
          <View style={styles.summaryTotal}>
            <Text variant="headlineMedium" style={styles.summaryAmount}>{formatAmount(total)}</Text>
            <Text variant="bodyLarge" style={muted}>{count === 1 ? t("1 spesa") : t("{p0} spese", { p0: count })}</Text>
          </View>
          {/* The same shares are written in the list below. */}
          <View aria-hidden style={styles.summaryBar}>
            {series.map((item) => <View key={item.key} style={[styles.summaryPart, { flexGrow: item.total, backgroundColor: seriesColor(item, chart) }]} />)}
          </View>
          <View role="list" style={styles.summaryList}>
            {series.map((item) => <View key={item.key} role="listitem" style={styles.summaryRow}>
              <View style={[styles.summaryDot, { backgroundColor: seriesColor(item, chart) }]} />
              <Text variant="bodyLarge" style={styles.summaryText}>{seriesLabel(item, t)}</Text>
              <Text variant="bodyLarge" style={styles.summaryValue}>{formatAmount(item.total)}</Text>
            </View>)}
          </View>
        </>}
      </RowBody>
      {count > 0 && <ActionRow icon={iconShapes.list} title={t("Vedi le spese")} onPress={() => setListed(true)} />}
    </ListGroup>
    {listed && <TransactionDetails actions={actions} title={dates} items={items} categories={categories} funds={funds} onClose={() => setListed(false)} />}
  </>;
}

type TimeChoice = 'morning' | 'lunch' | 'evening';
const timeChoiceOf = (hour: number): TimeChoice | null => (Object.entries(reminderPresets).find(([, value]) => value === hour)?.[0] as TimeChoice | undefined) ?? null;
const hours = Array.from({ length: reminderHourRange.max - reminderHourRange.min + 1 }, (_, index) => reminderHourRange.min + index);

// The hour at which reminders, summaries and renewals are delivered (clock of the device's time zone, written in 24 or 12 hours as chosen in the settings):
// Three presets followed by the controls for choosing a custom hour.
function ReminderTime({ hour, timeFormat, timeZone, onChange }: { hour: number; timeFormat: TimeFormat; timeZone: string; onChange: (hour: number) => void }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  // A saved custom hour starts with the switch on. Picking a preset turns the switch off.
  const [custom, setCustom] = useState(() => timeChoiceOf(hour) === null);
  const choice = custom ? null : timeChoiceOf(hour);
  const labels: Record<TimeChoice, string> = { morning: t("Mattina"), lunch: t("Pranzo"), evening: t("Sera") };
  const time = (value: number) => formatHour(value, timeFormat);
  // The zone is named only when it is not the device's own (a chosen one): the usual case stays a plain "alle 9:00".
  const zoneNote = timeZone !== autoTimeZone && timeZone !== deviceTimeZone() ? timeZoneCity(timeZone) : null;
  // Switching it off goes back to a quick choice: the morning one if the hour is not already one of the three.
  const toggleCustom = (on: boolean) => { setCustom(on); if (!on && timeChoiceOf(hour) === null) onChange(reminderPresets.morning); };
  return (
    <ListGroup icon={iconShapes.clock} label={t("Orario delle notifiche")}>
      <OptionRow icon={iconShapes.clock} title={t("Ora di arrivo")} subtitle={t("Vale per promemoria, riepiloghi e rinnovi.")}>
        <SegmentedButtons label={t("Orario delle notifiche")} value={choice ?? ''} onChange={(next) => { setCustom(false); onChange(reminderPresets[next as TimeChoice]); }}
          options={(['morning', 'lunch', 'evening'] as const).map((value) => ({ value, label: labels[value] }))} />
        <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{zoneNote ? t("Arrivano alle {p0} ({p1}).", { p0: time(hour), p1: zoneNote }) : t("Arrivano alle {p0}.", { p0: time(hour) })}</Text>
      </OptionRow>
      <ToggleRow icon={iconShapes.pencil} tone="secondary" title={t("Usa un’ora diversa")} subtitle={t("Scegli un’ora diversa da quelle sopra.")} value={custom} onChange={toggleCustom} />
      {/* Dimmed and inert while the switch is off. */}
      <RowBody>
        <View style={{ opacity: custom ? 1 : 0.38 }} {...(custom ? {} : { inert: true, 'aria-disabled': true })}>
          <MenuSelect panel label={t("Ora")} icon={iconShapes.clock} value={String(hour)} onChange={(value) => onChange(Number(value))}
            options={hours.map((value) => ({ value: String(value), label: time(value) }))} />
        </View>
      </RowBody>
    </ListGroup>
  );
}

// Page of the account menu (below Settings): system notifications of this browser, the backup reminder (Standard mode
// only: in the Advanced mode the data is in Firebase, and a JSON backup is a separate, manual choice), the spending
// summary, the subscription renewals and the fund budgets, each with its own switch. Every change applies at once and is kept in this browser. A tapped notification
// leads here.
export function NotificationsPage({ notifications, categories, funds, opened, onCloseOpened, exporting, onExport, timeFormat, timeZone, fundsShown, actions }: { actions: TransactionActions; notifications: Notifications; categories: readonly Category[]; funds: readonly Fund[]; fundsShown: boolean;
  opened: OpenedNotification | null; onCloseOpened: () => void; exporting: boolean; onExport: () => void; timeFormat: TimeFormat; timeZone: string }) {
  const { t, locale } = useI18n();
  const { colors } = useTheme();
  const { preferences: p, changePreferences, backupReminders, lastBackupAt, backupDue } = notifications;
  // Turning off the last notice also ends the subscription of this device and deletes its data from the push service: there is no
  // separate button for it (24 December, on request), and the privacy notice says so.
  const change = (next: Partial<typeof p>) => {
    changePreferences(next);
    const any = (value: typeof p) => (backupReminders && value.backupEnabled) || value.summaryEnabled || value.renewalEnabled || (fundsShown && value.budgetEnabled);
    if (notifications.push.status === 'active' && any(p) && !any({ ...p, ...next })) void notifications.push.disable();
  };
  const muted = { color: colors.onSurfaceVariant };
  // The reminder with its actions is a fallback (19 December, on request: the reminder belongs to the notifications, not to the
  // page): shown when system notifications are not active here, when Nummo's push service did not answer (the reminder may not
  // have arrived), or when the backup notification was tapped (where the system shows no actions, the tap leads here).
  const { status: pushStatus, failure: pushFailure } = notifications.push;
  const showBackupDue = backupDue && (pushStatus !== 'active' || pushFailure === 'service' || opened?.kind === 'backup');
  // Narrow page (phones, narrow windows, any zoom): short labels so the three choices fit one line under the label; the
  // accessible name stays the full one. Decided on the page's measured width, not the window class.
  const [pageWidth, setPageWidth] = useState(0);
  const compact = pageWidth > 0 && pageWidth < 640;
  // Small phones: the two backup buttons fit one row only without the icon and with a slightly smaller label.
  const tight = pageWidth > 0 && pageWidth < 370;
  const shortLabels: Record<NotificationFrequency, string> = { weekly: 'Settimana', biweekly: '14 giorni', monthly: 'Mese' };
  const frequencyOptions = notificationFrequencies.map((value) => ({ value, label: t(compact ? shortLabels[value] : notificationFrequencyLabels[value]),
    accessibilityLabel: t(notificationFrequencyLabels[value]) }));
  // `showLabel` off: the choices alone, over the whole width (the switch above already says what they are for); the name stays accessible.
  const frequency = (label: string, value: NotificationFrequency, onChange: (value: NotificationFrequency) => void, disabled: boolean, showLabel = true) => (
    // Laid out like the switch row above it: same text style and padding, the choices on the right (below when narrow).
    <View style={[styles.frequency, compact && styles.frequencyNarrow, !showLabel && styles.frequencyFull]}>
      {showLabel && <Text variant="bodyLarge" style={[styles.frequencyLabel, disabled && muted]}>{label}</Text>}
      {/* Segmented buttons: always one line, full width under the label on narrow pages, beside it on wide ones. */}
      <View style={[styles.frequencyChoices, (compact || !showLabel) && styles.frequencyChoicesNarrow]}>
        <SegmentedButtons label={label} options={frequencyOptions} value={value} disabled={disabled} onChange={onChange} />
      </View>
    </View>
  );
  return (
    <View style={styles.root} onLayout={({ nativeEvent }) => setPageWidth(nativeEvent.layout.width)}>
      {opened?.kind === 'summary' && opened.from && opened.to &&
        <OpenedSummary actions={actions} notifications={notifications} from={opened.from} to={opened.to} categories={categories} funds={funds} onClose={onCloseOpened} />}
      <SystemNotifications push={notifications.push} />
      <ReminderTime hour={p.reminderHour} timeFormat={timeFormat} timeZone={timeZone} onChange={(reminderHour) => change({ reminderHour })} />
      {backupReminders && <ListGroup icon={iconShapes.database} label={t("Promemoria backup")}>
        <ToggleRow icon={iconShapes.database} title={t("Attiva promemoria backup")} value={p.backupEnabled} onChange={(backupEnabled) => change({ backupEnabled })}
          subtitle={t("Solo se i dati sono cambiati dall’ultimo backup.")} />
        <RowDivider />
        <RowBody>
          {frequency(t("Frequenza del promemoria"), p.backupFrequency, (backupFrequency) => change({ backupFrequency }), !p.backupEnabled)}
          <Text variant="bodyMedium" style={muted}>{lastBackupAt
            ? t("Ultimo backup: {p0}", { p0: new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(lastBackupAt)) })
            : t("Nessun backup finora.")}</Text>
          {showBackupDue && <View style={styles.block}>
            <Text variant="bodyMedium">{t("I dati sono cambiati dall’ultimo backup: è il momento di esportarne una copia.")}</Text>
            <View style={styles.actions}>
              <Button mode="contained-tonal" style={[styles.pill, compact && styles.pillWide]} compact={compact} labelStyle={tight && styles.tightLabel} icon={tight ? undefined : icon(iconShapes.download)} loading={exporting} disabled={exporting} onPress={onExport}>{t("Esporta backup")}</Button>
              <Button mode="outlined" style={[styles.pill, compact && styles.pillWide]} compact={compact} labelStyle={tight && styles.tightLabel} disabled={exporting} onPress={notifications.snoozeBackup}>{t("Ricordamelo tra 3 giorni")}</Button>
            </View>
          </View>}
        </RowBody>
      </ListGroup>}
      <ListGroup icon={iconShapes.chart} label={t("Riepilogo spese")}>
        <ToggleRow icon={iconShapes.chart} title={t("Attiva riepilogo spese")} value={p.summaryEnabled} onChange={(summaryEnabled) => change({ summaryEnabled })}
          subtitle={t("Un riepilogo delle tue spese del periodo appena concluso.")} />
        <RowDivider />
        <RowBody>{frequency(t("Frequenza del riepilogo"), p.summaryFrequency, (summaryFrequency) => change({ summaryFrequency }), !p.summaryEnabled, false)}</RowBody>
      </ListGroup>
      <ListGroup icon={iconShapes.calendar} label={t("Rinnovi degli abbonamenti")}>
        <ToggleRow icon={iconShapes.calendar} title={t("Avvisa prima dei rinnovi")} value={p.renewalEnabled} onChange={(renewalEnabled) => change({ renewalEnabled })}
          subtitle={t("Una notifica il giorno prima del rinnovo di un abbonamento attivo.")} />
      </ListGroup>
      {fundsShown && <ListGroup icon={iconShapes.wallet} label={t("Budget dei fondi")}>
        <ToggleRow icon={iconShapes.wallet} title={t("Avvisa se supero il budget")} value={p.budgetEnabled} onChange={(budgetEnabled) => change({ budgetEnabled })}
          subtitle={t("Una notifica appena superi il budget mensile di un fondo.")} />
      </ListGroup>}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { width: '100%', gap: layout.sectionGap },
  frequency: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: spacing.lg,
    rowGap: spacing.md, minHeight: 40 },
  // Phones: the choices sit a little lower under the label (20 instead of 12).
  frequencyNarrow: { rowGap: spacing.lg + spacing.xs },
  frequencyFull: { justifyContent: 'flex-start' },
  frequencyLabel: { flexShrink: 1 },
  frequencyChoices: { width: 420, maxWidth: '100%' },
  frequencyChoicesNarrow: { width: '100%' },
  summaryHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  // The full touch area without making the card taller or moving the cross off its edge.
  summaryClose: { width: 44, height: 44, borderRadius: radius.pill, margin: 0, marginVertical: -spacing.md, marginRight: -spacing.md },
  summaryText: { flex: 1, minWidth: 0 },
  summaryTotal: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: spacing.md },
  summaryAmount: { fontWeight: '600', fontVariant: ['tabular-nums'] },
  summaryBar: { flexDirection: 'row', height: spacing.lg, gap: groupGap, borderRadius: radius.pill, overflow: 'hidden' },
  // A very small share still shows.
  summaryPart: { flexBasis: 0, minWidth: spacing.xs, borderRadius: spacing.xs },
  summaryList: { gap: spacing.sm },
  summaryRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  summaryDot: { width: 10, height: 10, borderRadius: radius.pill },
  summaryValue: { fontWeight: '600', fontVariant: ['tabular-nums'], textAlign: 'right' },
  block: { gap: spacing.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  pill: { borderRadius: radius.pill },
  // Both across the row on narrow pages; they wrap only with a very large system text.
  pillWide: { flexGrow: 1 },
  tightLabel: { fontSize: 13 },
});
