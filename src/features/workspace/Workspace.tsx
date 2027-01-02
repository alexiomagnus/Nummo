import { skipPayment } from '../../domain/skippedPayments';
import { ArchiveCurrency, useI18n } from '../../i18n/I18nProvider';
import { hasAmounts } from '../../domain/currency';
import { CurrencyCard, CurrencyWelcome } from '../currency/CurrencyChoice';
import { CurrencyRestart } from '../currency/CurrencyRestart';
import { useArchiveCurrency, type ArchiveCurrencyState } from '../currency/useArchiveCurrency';
import { Activity, lazy, Suspense, startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useWideForm } from '../../theme/useSizeClass';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { Spinner } from '../../components/Spinner';
import { Button } from '../../components/Button';
import { AppShell, type Destination } from '../../components/AppShell';
import { Card } from '../../components/Card';
import { PageHeader } from '../../components/PageHeader';
import { useSnackbar } from '../../components/SnackbarHost';
import { SyncChip } from '../../components/SyncChip';
import { iconShapes } from '../../components/SvgIcon';
import { TipNote } from '../../components/TipNote';
import { layout, radius, spacing } from '../../theme/tokens';
import { describeSync, hasUsableCategorySnapshot } from './syncStatus';
import { seededKey, shouldSeedDefaultCategories } from './seedDefaults';
import { HybridConnectionNotice } from './HybridConnectionNotice';
import { allFunds, effectiveFundFilter, expandOccurrences, filterByFund, matchesFund, noFund, subscriptionSummaries } from '../../domain/history';
import { monthRange, monthRenewals } from '../../domain/monthSpending';
import { dataOf } from '../../domain/expense';
import { applyReactivation } from '../../domain/reactivation';
import { setStatus, statusChangeProblem, type SubscriptionStatus } from '../../domain/subscription';
import { SegmentedButtons } from '../../components/SegmentedButtons';
import { civilToday } from '../../domain/policy';
import { done, stepBack, visit, type Trail } from './pageTrail';
import type { ExpenseRecord } from '../../domain/contract';
import type { Category } from '../../domain/category';
import { categoryUsage, missingDefaultCategories } from '../../domain/category';
import { CategorySettings } from '../categories/CategorySettings';
import { useRemoteCategories } from '../categories/useRemoteCategories';
import type { DashboardPreferences, StartPage } from '../settings/preferences';
import { Dashboard } from '../dashboard/Dashboard';
import { chosenWidth, ExpenseForm, type SplitTarget } from '../expenses/ExpenseForm';
import { ExpenseEditor } from '../expenses/ExpenseEditor';
import { useRemoteExpenses } from '../expenses/useRemoteExpenses';
import { useRemoteMerchants } from '../expenses/useRemoteMerchants';
import { rankDescriptions } from '../../domain/description';
import { frequentCategories } from '../../domain/frequentCategories';
import { categoryTiles } from '../expenses/OpenChoices';
import { merchantKey, rankMerchants, type RankedMerchant } from '../../domain/merchant';
import { MerchantsPage } from '../merchants/MerchantsPage';
import { InfoPage, type InfoView } from '../info/InfoPage';
import { ExpenseList } from '../history/ExpenseList';
import { ExpenseDetail, type ExpenseDetailValue } from '../history/ExpenseDetail';
import { SubscriptionDetail, type SubscriptionDetailValue } from '../history/SubscriptionDetail';
import { SubscriptionList } from '../history/SubscriptionList';
import { makeBackup } from '../../domain/backup';
import { backendMode, firestoreEmulator } from '../../services/backendConfig';
import type { LocalStore } from '../../services/localStore';
import { BackupActions, download, downloadBackup, saveBackup, unsavedReason } from '../backup/BackupActions';
import { ListGrid } from '../../components/ActionList';
import { message } from '../expenses/useRemoteExpenses';
import { NotificationsPage } from '../notifications/NotificationsPage';
import { TourSettings } from '../tour/TourSettings';
import { WelcomeTour } from '../tour/WelcomeTour';
import { ProfileOffer } from '../settings/ProfileOffer';
import { announceProfile } from '../settings/profileEdits';
import { useOwnProfile } from '../shared/useOwnProfile';
import { useNotifications } from '../notifications/useNotifications';
import { onNotificationOpened, type OpenedNotification } from '../../services/pushNotifications';
import { onPrefillLink } from '../../services/prefillLink';
import type { PrefillLink } from '../../domain/prefillLink';
import type { DataStore } from '../../services/dataStore';
import type { ExpenseStore } from '../expenses/expenseStore';
import { FundsPage } from '../funds/FundsPage';
import { FundFilter } from '../funds/FundFilter';
import { allCategories } from '../history/SubscriptionList';
import { useRemoteFunds, type RemoteFunds } from '../funds/useRemoteFunds';
import { DoneButton } from '../../components/DoneButton';
import { PreferredCategoriesCard } from '../categories/PreferredCategoriesCard';
import { PreferredFundCard } from '../funds/PreferredFundCard';
import { emptyPreferredDefaults } from '../../domain/preferredDefaults';
import { usePreferredDefaults } from './usePreferredDefaults';
import type { FundChoice } from '../funds/FundField';
import { FundsShownContext } from '../funds/fundsShown';
import { monthOf, monthOverview } from '../../domain/funds';
import { ListsPage } from '../lists/ListsPage';
import { useBackLayer } from '../../components/BackNavigation';
import { closeAllScreens } from '../../components/ScreenLayer';
import { backLevels } from '../../theme/backStack';
import { usePageWarmup, warmPage } from '../../theme/pageWarmup';
import { useSizeClass } from '../../theme/useSizeClass';
import { useRemoteLists, type RemoteLists } from '../lists/useRemoteLists';
import { TemplatesPage } from '../templates/TemplatesPage';
import { useRemoteTemplates, type RemoteTemplates } from '../templates/useRemoteTemplates';
import { invitation } from '../../services/roomInvitation';
import { pendingJoin } from '../../services/roomSignIn';
import { SharedPage } from '../shared/SharedPage';
import { pendingRequests } from '../shared/sharedText';
import { SharedGroupDetail } from '../shared/SharedGroupDetail';
import { SharedGroupEditor } from '../shared/SharedGroupEditor';
import { SharedEntryEditor } from '../shared/SharedEntryEditor';
import { SettlementEditor } from '../shared/SettlementEditor';
import { useRemoteShared, type RemoteShared } from '../shared/useRemoteShared';
import { roomLocked } from '../shared/useRooms';
import { useRemoteTrips, type RemoteTrips } from '../trips/useRemoteTrips';
import { FeaturePage } from '../../components/FeaturePage';
import { TripRows, TripsPage } from '../trips/TripsPage';
import { TripDetail } from '../trips/TripDetail';
import { TripEditor } from '../trips/TripEditor';
import { moneyOf } from '../trips/tripText';
import { sortTrips, tripFields, tripsUnderway } from '../../domain/trip';
import { repaymentFund, type SharedDebt, type SharedEntryData, type SyncedSharedEntry, type SyncedSharedGroup } from '../../domain/sharedExpense';
import { paidByOthers } from '../../domain/roomLedger';
import { ReceiptsPage, type ReceiptsView } from '../receipts/ReceiptsPage';
import { useRemoteReceipts, type RemoteReceipts } from '../receipts/useRemoteReceipts';

type Section = 'expense' | 'list' | 'dashboard' | 'funds' | 'lists' | 'categories' | 'trips' | 'receipts' | 'backup' | 'merchants' | 'info' | 'settings' | 'notifications';
// "Nuova spesa" is the primary action (FAB), not a destination: one primary navigation only.
// Categories and import/export open from the account menu, outside the main destinations.
const destinations: readonly Destination<Section>[] = [
  { value: 'list', label: 'Uscite', icon: iconShapes.list },
  { value: 'dashboard', label: 'Analisi', icon: iconShapes.chart },
  { value: 'funds', label: 'Fondi', icon: iconShapes.wallet },
  { value: 'lists', label: 'Liste', icon: iconShapes.checklist },
];
// The Spese page has three views: everything spent (subscription payments too, as in Analisi), subscriptions (every recurring series) and the groups of shared expenses.
type ListView = 'expenses' | 'subscriptions' | 'shared';
// Short labels keep the segmented button on one line at every width; the accessible name of the second is the full one.
const listViews = [{ value: 'expenses', label: 'Spese' }, { value: 'subscriptions', label: 'Abbonamenti' }, { value: 'shared', label: 'Condivise' }] as const;
const headings: Record<Section, string> = { expense: 'Nuova spesa', list: 'Uscite', dashboard: 'Analisi', funds: 'Fondi', lists: 'Liste', categories: 'Categorie & templates', trips: 'Viaggi', receipts: 'Scansioni & AI', backup: 'Archiviazione e backup', merchants: 'Esercenti', info: 'Info', settings: 'Impostazioni', notifications: 'Notifiche' };

// The page the app opens on (Settings → Funzionalità); "Fondi" or "Liste" switched off opens "Nuova spesa". The startup placeholder uses it too,
// so the title and the selected destination are the final ones from the first frame.
export const startSection = (preferences: Pick<DashboardPreferences, 'startPage' | 'listsEnabled' | 'fundsEnabled'>): StartPage =>
  (preferences.startPage === 'lists' && !preferences.listsEnabled) || (preferences.startPage === 'funds' && !preferences.fundsEnabled) ? 'expense' : preferences.startPage;
const shownDestinations = (lists: boolean, funds: boolean) => destinations.filter((entry) => (lists || entry.value !== 'lists') && (funds || entry.value !== 'funds'));

// Pages of the account menu: outside the destinations, "Fatto" returns where they were opened from.
const accountPages: ReadonlySet<Section> = new Set(['categories', 'trips', 'receipts', 'backup', 'merchants', 'info', 'settings', 'notifications']);

const startGateMs = 4000;

// Keyed by UID in App: every listener, draft and view is discarded on account change.
type DashboardSettingsProps = {
  dashboardPreferences: DashboardPreferences;
  onChangeDashboardPreferences: (change: Partial<DashboardPreferences>) => void;
};

// `renderSettings` draws the settings page (preferences live in App); `onDone` returns to the originating section.
type AccountPageProps = { categoriesRequest?: number; tripsRequest?: number; receiptsRequest?: number; backupRequest?: number; merchantsRequest?: number; infoRequest?: number; settingsRequest?: number; notificationsRequest?: number; renderSettings?: (onDone: () => void, archiveSections?: ReactNode, onResetArchive?: () => void) => ReactNode;
  // Storage section of the backup page (where the data is, protection, mode change), drawn by the app for the current mode;
  // a function receives the open archive (Advanced: the move of data between modes) and whether the page is shown.
  storage?: StorageSlot };
export type StorageSlot = ReactNode | ((archive: { backend: DataStore; enabled: boolean; shown: boolean; archive: unknown }) => ReactNode);

// `localArchive`: the device archive's change clock, given only in the Standard mode (backup reminder).
type WorkspaceProps = { storageNote: string; topActions?: ReactNode; onReleased?: () => void; localArchive?: LocalStore } & AccountPageProps & DashboardSettingsProps;

// The workspace on any store (Firestore or this device). `scope` names the archive for the few browser-side
// identifiers kept per archive (default fund, one-time default categories): the UID, or `local`.
export function DataWorkspace({ backend, scope: uid, storageNote, topActions, onReleased, localArchive, dashboardPreferences, onChangeDashboardPreferences, categoriesRequest = 0, tripsRequest = 0, receiptsRequest = 0, backupRequest = 0, merchantsRequest = 0, infoRequest = 0, settingsRequest = 0, notificationsRequest = 0, renderSettings, storage, googlePhoto = null }: { backend: DataStore; scope: string; googlePhoto?: string | null } & WorkspaceProps) {
  const local = backend.kind === 'local';
  const store = useRemoteExpenses(backend, storageNote);
  const categoryState = useRemoteCategories(backend);
  const fundState = useRemoteFunds(backend);
  const listState = useRemoteLists(backend);
  const merchantState = useRemoteMerchants(backend);
  const templateState = useRemoteTemplates(backend);
  const receiptState = useRemoteReceipts(backend);
  const currencyState = useArchiveCurrency(backend, store.expenses);
  const { currency } = currencyState;
  const sharedState = useRemoteShared(backend, currency, uid);
  useOwnProfile(uid, sharedState.rooms.rooms, dashboardPreferences.userName, googlePhoto);
  const tripState = useRemoteTrips(backend);
  // The device archive needs no network: "online" only gates what waits for a server.
  const [browserOnline, setOnline] = useState(navigator.onLine);
  const online = local || browserOnline;
  const [today, setToday] = useState(() => civilToday());
  useEffect(() => {
    const change = () => { setOnline(navigator.onLine); setToday(civilToday()); };
    window.addEventListener('online', change); window.addEventListener('offline', change); window.addEventListener('focus', change);
    const timer = setInterval(() => setToday(civilToday()), 60000);
    return () => { clearInterval(timer); window.removeEventListener('online', change); window.removeEventListener('offline', change); window.removeEventListener('focus', change); };
  }, []);
  // What the owner spent: the saved expenses and the owner's share of the shared ones (sharedExpense.ts, never saved as expenses).
  const spending = useMemo(() => sharedState.spending.length ? [...store.expenses, ...sharedState.spending] : store.expenses, [store.expenses, sharedState.spending]);
  const occurrences = useMemo(() => expandOccurrences(spending, today), [spending, today]);
  const subscriptions = useMemo(() => subscriptionSummaries(store.expenses, today), [store.expenses, today]);
  // Merchants ranked by how often and how recently the expenses use them (suggestions of "Esercente").
  const merchants = useMemo(() => rankMerchants(merchantState.merchants, store.expenses, today), [merchantState.merchants, store.expenses, today]);
  // Lists, merchants and templates count once loaded: a listener that fails (e.g. Rules not yet published) must not block expenses and funds.
  const pending = Boolean(store.sync?.pending || categoryState.sync.pending || fundState.sync.pending || listState.sync.pending || merchantState.sync.pending
    || templateState.sync.pending || sharedState.sync.pending || tripState.sync.pending);
  const cached = Boolean(store.sync?.fromCache || categoryState.sync.fromCache || fundState.sync.fromCache || (listState.ready && listState.sync.fromCache)
    || (merchantState.ready && merchantState.sync.fromCache) || (templateState.ready && templateState.sync.fromCache)
    || (sharedState.ready && sharedState.sync.fromCache) || (tripState.ready && tripState.sync.fromCache));
  // Funds are part of the archive: the form waits for them too, so the fund field never appears late.
  const ready = store.ready && categoryState.ready && fundState.ready;
  const synchronized = ready && !pending && !cached && online;
  const error = store.error || categoryState.error || currencyState.error;
  const status = describeSync({ ready, online, pending, cached, error, local });
  // The first screen waits for what it needs (both first snapshots, usable categories) so it does not appear
  // piece by piece. Released for good by an error or after a few seconds: never a permanent block (offline, slow link).
  // Movements are not needed by the form: only the funds themselves gate it (useRemoteFunds, `fundsReady`).
  const [released, setReleased] = useState(false);
  const dataReady = store.ready && currencyState.known && categoryState.ready && fundState.fundsReady && hasUsableCategorySnapshot(categoryState);
  useEffect(() => {
    if (released) return;
    if (dataReady || error) { setReleased(true); return; }
    const timer = setTimeout(() => setReleased(true), startGateMs);
    return () => clearTimeout(timer);
  }, [released, dataReady, error]);
  // Whether the archive holds amounts: its currency is then settled.
  const amounts = useMemo(() => hasAmounts({ expenses: store.expenses, funds: fundState.funds, movements: fundState.movements, templates: templateState.templates, trips: tripState.trips,
    receipts: receiptState.receipts, shared: { entries: [...sharedState.entries, ...sharedState.rooms.spending] }, lists: [{ total_minor: null, items: listState.items }, ...listState.lists.map((list) => ({ total_minor: list.total_minor, items: [] }))] }),
  [store.expenses, fundState.funds, fundState.movements, templateState.templates, tripState.trips, receiptState.receipts, sharedState.entries, sharedState.rooms.spending, listState.items, listState.lists]);
  // The currency is asked once, before the tour, in an archive confirmed empty. Decided at the start and not again: emptying an archive
  // in use asks nothing. Offline, on an error or with older Rules it is not asked, and the tour goes on.
  const [currencyStep, setCurrencyStep] = useState<'waiting' | 'ask' | 'done'>('waiting');
  const everythingLoaded = synchronized && listState.ready && templateState.ready && receiptState.ready && sharedState.ready && tripState.ready;
  const listenerError = Boolean(error || fundState.error || listState.error || templateState.error || receiptState.error || sharedState.error || tripState.error);
  useEffect(() => {
    if (currencyStep !== 'waiting') return;
    if (currencyState.saved || amounts || !online || currencyState.refused || listenerError) setCurrencyStep('done');
    else if (everythingLoaded && currencyState.confirmed) setCurrencyStep('ask');
  }, [currencyStep, currencyState, amounts, online, listenerError, everythingLoaded]);
  const closeCurrency = useCallback(() => setCurrencyStep('done'), []);
  // Tells the app that the real screen is ready to replace the startup placeholder (App.tsx).
  useEffect(() => { if (released) onReleased?.(); }, [released]);
  return <ArchiveCurrency currency={currency}><WorkspaceNavigation currencyState={currencyState} currencyStep={currencyState.saved ? 'done' : currencyStep} closeCurrency={closeCurrency} amounts={amounts} dashboardPreferences={dashboardPreferences} onChangeDashboardPreferences={onChangeDashboardPreferences}
    uid={uid} backend={backend} store={store} localArchive={localArchive} categoryState={categoryState} starting={!released}
    listState={listState} templateState={templateState} receiptState={receiptState} sharedState={sharedState} tripState={tripState} spending={spending} occurrences={occurrences} subscriptions={subscriptions} merchants={merchants}
    online={online} connected={browserOnline} synchronized={synchronized} error={error} fundState={fundState} today={today}
    renderSettings={renderSettings} storage={storage} settingsRequest={settingsRequest} notificationsRequest={notificationsRequest} categoriesRequest={categoriesRequest} tripsRequest={tripsRequest}
    receiptsRequest={receiptsRequest} backupRequest={backupRequest} merchantsRequest={merchantsRequest} infoRequest={infoRequest} topActions={topActions} status={status} /></ArchiveCurrency>;
}

// Navigation is presentation state: switching pages does not rerun the remote hooks or recreate their store objects.
function WorkspaceNavigation({ categoriesRequest = 0, tripsRequest = 0, receiptsRequest = 0, backupRequest = 0, merchantsRequest = 0, infoRequest = 0, settingsRequest = 0, notificationsRequest = 0, topActions, status, ...props }:
  Omit<SectionsProps, 'section' | 'onNavigate' | 'onDone' | 'openTrip' | 'onTrip' | 'onTrips' | 'tripRequest'> & AccountPageProps & {
    topActions?: ReactNode; status: ReturnType<typeof describeSync>;
  }) {
  const { t } = useI18n();
  const [{ section, trail }, setNavigation] = useState<{ section: Section; returnTo: Section; trail: Trail<Section> }>(() => ({ section: startSection(props.dashboardPreferences), returnTo: 'list', trail: [] }));
  const navigate = useCallback((next: Section) => {
    // Screens opened on the current page (a detail, an editor, the date picker) close before another page shows; one that cannot
    // close (an operation running) keeps the page where it is.
    if (!closeAllScreens()) return;
    // Let React yield during a first, expensive page render so touch feedback can keep running.
    startTransition(() => setNavigation((previous) => previous.section === next ? previous : { section: next,
      returnTo: accountPages.has(next) && !accountPages.has(previous.section) ? previous.section : previous.returnTo,
      trail: visit(previous.trail, previous.section, next) }));
  }, []);
  // The open trip lasts while "Nuova spesa" is visited, so Back returns to it. `direct`: opened from Uscite, where its Back returns.
  const [trip, setTrip] = useState<OpenTrip | null>(null);
  const openTrip = useCallback((next: OpenTrip | null) => { setTrip(next); if (next?.direct) navigate('trips'); }, [navigate]);
  const openTrips = useCallback(() => { setTrip(null); navigate('trips'); }, [navigate]);
  // "Nuova spesa" pressed inside a trip: that trip is chosen. Each press is a new object.
  const [tripRequest, setTripRequest] = useState<{ id: string } | null>(null);
  const select = (next: Section) => {
    // "Nuova spesa" pressed on its own page closes it: one step back, or Uscite when it was the first page. What was written stays.
    if (next === 'expense' && section === 'expense') {
      if (trail.length === 0) navigate('list'); else if (closeAllScreens()) goBack();
      return;
    }
    if (next === 'expense' && section === 'trips' && trip) setTripRequest({ id: trip.id });
    navigate(next);
  };
  // "Fatto" of an account page: the page it was opened from, as a step back when that is the previous page (pageTrail.ts).
  const finish = useCallback(() => {
    if (!closeAllScreens()) return;
    startTransition(() => setNavigation((previous) => {
      const step = done(previous.trail, previous.section, previous.returnTo);
      return { section: step.to, returnTo: previous.returnTo, trail: step.trail };
    }));
  }, []);
  // Back (Android, browser): exactly one step, to the page visited before (user's request, 22 November; before, every
  // destination went back to "Nuova spesa"). With nothing before it, to "Nuova spesa"; from there Back leaves the app.
  // The layer registers again after each step (`key`), since Back has already removed it from the stack.
  const goBack = () => {
    const step = stepBack(trail, section, 'expense');
    if (!step) return;
    startTransition(() => setNavigation((previous) => ({ ...previous, section: step.to, trail: step.trail })));
  };
  useBackLayer(section !== 'expense' || trail.length > 0, backLevels.page, goBack, `${section}:${trail.length}`);
  useRequest(categoriesRequest, () => navigate('categories'));
  // From the menu, always the list of the trips.
  useRequest(tripsRequest, openTrips);
  useRequest(receiptsRequest, () => navigate('receipts'));
  useRequest(backupRequest, () => navigate('backup'));
  useRequest(merchantsRequest, () => navigate('merchants'));
  useRequest(infoRequest, () => navigate('info'));
  useRequest(settingsRequest, () => navigate('settings'));
  useRequest(notificationsRequest, () => navigate('notifications'));
  // "Liste" or "Fondi" switched off in Impostazioni: no destination, and a page reached by Back or a saved trail moves on to Spese.
  const { listsEnabled, fundsEnabled } = props.dashboardPreferences;
  useEffect(() => { if ((!listsEnabled && section === 'lists') || (!fundsEnabled && section === 'funds')) navigate('list'); }, [listsEnabled, fundsEnabled, section, navigate]);
  return <AppShell destinations={shownDestinations(listsEnabled, fundsEnabled).map((entry) => ({ ...entry, label: t(entry.label) }))} selected={section} onSelect={select}
    fab={{ label: t("Nuova spesa"), closeLabel: t("Chiudi Nuova spesa"), icon: iconShapes.plus, target: 'expense' }} drawerToggle={props.dashboardPreferences.drawerToggle}
    brand={{ label: t("Info"), onPress: () => navigate('info') }} actions={<><SyncChip status={status} />{topActions}</>}>
    <Sections {...props} section={section} onNavigate={navigate} onDone={finish} openTrip={trip} onTrip={openTrip} onTrips={openTrips} tripRequest={tripRequest} />
  </AppShell>;
}

// A request from the account menu (a counter kept in App) is an event: only a change opens the page. The counter survives
// a remount of the UID-keyed workspace (sign-out and sign-in again without a reload), and an old request must not reopen
// its page then (it used to happen with Categories, which checked `> 0`).
function useRequest(request: number, open: () => void) {
  const last = useRef(request);
  useEffect(() => {
    if (request === last.current) return;
    last.current = request;
    open();
  }, [request]);
}

// The shell is available during Auth restoration; do not draw a second form with fake empty data.
const loadingSync = describeSync({ ready: false, online: true, pending: false, cached: false, error: null });

export function StartupWorkspace({ start = 'expense', lists = true, funds = true, topActions }: { start?: StartPage; lists?: boolean; funds?: boolean; topActions?: ReactNode }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  return (
    <AppShell destinations={shownDestinations(lists, funds).map((entry) => ({ ...entry, label: t(entry.label) }))} selected={start} onSelect={() => {}}
      fab={{ label: t("Nuova spesa"), closeLabel: t("Chiudi Nuova spesa"), icon: iconShapes.plus, target: 'expense' }}
      actions={<><SyncChip status={loadingSync} />{topActions}
        {/* Where the account avatar will appear: the buttons beside it do not move. */}
        <View style={styles.avatarSlot}><View style={[styles.avatarDot, { backgroundColor: colors.primaryContainer }]} /></View></>}>
      <PageHeader title={t(headings[start])} />
      {/* Same structure as the real page (a growing form area with the spinner overlaid at its top): on phones the shell
          centres short pages vertically, so a bare spinner would put the title mid-screen and make it jump when the form
          replaces this placeholder (issue #5). */}
      <View style={styles.grow}>
        <View style={styles.startingOverlay}><Spinner label={t("Caricamento dei dati")} /></View>
      </View>
    </AppShell>
  );
}

// Expenses the server never confirmed, as a backup to import later. A merchant that was lost with them (created in the same
// write) is left out of the expense, so the file stays importable. The currency is theirs: one refused after "Cambia valuta" is in the old one.
function recoveryBackup(expenses: readonly ExpenseRecord[], currency: ArchiveCurrencyState['currency'], categories: readonly Category[], merchants: readonly RankedMerchant[]) {
  const known = new Set(merchants.map((m) => m.id));
  const records = expenses.map((e) => (e.merchant_id && !known.has(e.merchant_id) ? { ...e, merchant_id: null } : e));
  return makeBackup({ currency: records[0]?.currency ?? currency, expenses: records, categories, merchants: merchants.filter((m) => records.some((e) => e.merchant_id === m.id)) });
}

type OpenTrip = Readonly<{ id: string; direct?: boolean }>;
type SectionsProps = DashboardSettingsProps & {
  uid: string; section: Section; onNavigate: (section: Section) => void; onDone: () => void; backend: DataStore; store: ExpenseStore;
  listState: RemoteLists; templateState: RemoteTemplates; receiptState: RemoteReceipts;
  // `currencyStep`: the question of the first start (`ask`); the tour waits for its answer. `amounts`: the archive holds amounts.
  currencyState: ArchiveCurrencyState; currencyStep: 'waiting' | 'ask' | 'done'; closeCurrency: () => void; amounts: boolean;
  sharedState: RemoteShared; tripState: RemoteTrips; spending: readonly ExpenseRecord[];
  openTrip: OpenTrip | null; onTrip: (trip: OpenTrip | null) => void; onTrips: () => void; tripRequest: { id: string } | null;
  categoryState: ReturnType<typeof useRemoteCategories>; occurrences: ReturnType<typeof expandOccurrences>;
  subscriptions: ReturnType<typeof subscriptionSummaries>; merchants: readonly RankedMerchant[];
  // `connected`: the browser has a network, in Standard too, for the synced groups.
  online: boolean; connected: boolean; synchronized: boolean; error: string | null; starting: boolean;
  fundState: RemoteFunds; today: string; renderSettings?: (onDone: () => void, archiveSections?: ReactNode, onResetArchive?: () => void) => ReactNode; storage?: StorageSlot; localArchive?: LocalStore;
};

const RoomPanel = lazy(async () => ({ default: (await import('../shared/RoomPanel')).RoomPanel }));

function Sections({ dashboardPreferences, onChangeDashboardPreferences, uid, section, onNavigate, onDone, listState, templateState, receiptState, currencyState, currencyStep, closeCurrency, amounts, sharedState, tripState, openTrip, onTrip, onTrips, tripRequest, spending, backend, store, categoryState, occurrences, subscriptions, merchants, online, connected, synchronized, error, starting, fundState, today, renderSettings, storage, localArchive }: SectionsProps) {
  const { t, language, currency } = useI18n();
  const theme = useTheme();
  // On wide windows the shortcuts of Nuova spesa stand beside its title, drawn by the form.
  const formOpen = section === 'expense', wideForm = useWideForm();
  const [shortcutSlot, setShortcutSlot] = useState<HTMLElement | null>(null);
  const notify = useSnackbar();
  const [editing, setEditing] = useState<ExpenseRecord | null>(null);
  const [chosenView, setListView] = useState<ListView>('expenses');
  const { sharedEnabled, subscriptionsEnabled, fundsEnabled, templatesShown } = dashboardPreferences;
  const listView: ListView = (chosenView === 'shared' && !sharedEnabled) || (chosenView === 'subscriptions' && !subscriptionsEnabled) ? 'expenses' : chosenView;
  const lastInvitation = useRef('');
  useEffect(() => {
    const open = (event?: Event) => {
      // The same link opened again (the Android app) counts: only the effect running again does not.
      if (starting || !sharedEnabled || !(invitation(location.href) || pendingJoin()) || (!event && lastInvitation.current === location.href)) return;
      lastInvitation.current = location.href;
      setListView('shared');
      onNavigate('list');
    };
    open();
    window.addEventListener('hashchange', open);
    return () => window.removeEventListener('hashchange', open);
  }, [starting, sharedEnabled, onNavigate]);
  // Trips: the expenses of each, the one under way and those a new expense can choose. Errors do not hold back the form, nor older Rules.
  const { trips } = tripState;
  const tripExpenses = useMemo(() => {
    const groups = new Map<string, ExpenseRecord[]>(trips.map((trip) => [trip.id, []]));
    for (const expense of store.expenses) if (expense.trip_id) groups.get(expense.trip_id)?.push(expense);
    return groups;
  }, [trips, store.expenses]);
  const activeTrips = useMemo(() => sortTrips(trips, today).active, [trips, today]);
  const underway = useMemo(() => tripsUnderway(trips, today), [trips, today]);
  const tripNotes = useMemo(() => {
    const names = new Map(trips.map((trip) => [trip.id, trip.name]));
    return new Map(store.expenses.flatMap((expense) => {
      const note = [expense.trip_id && names.get(expense.trip_id), expense.original && moneyOf(expense.original.currency, currency, language).local(expense.original.amount_minor)].filter(Boolean).join(' · ');
      return note ? [[expense.id, note] as const] : [];
    }));
  }, [trips, store.expenses, currency, language]);
  const shownTrip = section === 'trips' && openTrip ? trips.find((trip) => trip.id === openTrip.id) ?? null : null;
  const [tripEditor, setTripEditor] = useState<'new' | 'open' | null>(null);
  // The open trip went away (deleted on another device): its editor with it.
  useEffect(() => { if (tripEditor === 'open' && !shownTrip) setTripEditor(null); }, [tripEditor, shownTrip]);
  const closeTripEditor = () => { setTripEditor(null); tripState.clearError(); };
  const canWriteTrips = synchronized && tripState.ready;
  const leaveTrip = () => { if (openTrip?.direct) onDone(); else onTrip(null); };
  useBackLayer(shownTrip !== null && !openTrip?.direct, backLevels.detail, leaveTrip, openTrip?.id);
  const openFromOutgoings = useCallback((id: string) => onTrip({ id, direct: true }), [onTrip]);
  const tripsReady = tripState.ready || tripState.error !== null;
  // Categorie and Templates are the two halves of one page (27 December, on request).
  const [categoryView, setCategoryView] = useState<'categories' | 'templates'>('categories');
  useEffect(() => { if (section !== 'categories') setCategoryView('categories'); }, [section]);
  const { preferred, error: preferredError, change: changePreferred } = usePreferredDefaults(backend, uid);
  // With the funds hidden a new record has none: a preferred one would be set without being seen.
  const defaultFundId = fundsEnabled ? preferred.fund : '';
  // The page opens on the scans, and on its settings when asked from "Compila con AI".
  const [receiptsView, setReceiptsView] = useState<ReceiptsView>('scans');
  useEffect(() => { if (section !== 'receipts') setReceiptsView('scans'); }, [section]);
  const openFunds = useCallback(() => onNavigate('funds'), [onNavigate]);
  const openAiSettings = useCallback(() => { onNavigate('receipts'); setReceiptsView('settings'); }, [onNavigate]);
  const clearArchivedFund = useCallback((id: string) => {
    if (defaultFundId === id) changePreferred({ fund: '' });
  }, [defaultFundId, changePreferred]);
  // What the pages without funds of their own show: none while hidden (Analisi, budget notifications).
  const shownFunds = fundsEnabled ? fundState.funds : noFunds;
  // Remaining budget of this month, for the fund field of the forms (same figures as the Funds page).
  const fundSummary = useMemo(() => monthOverview({ funds: fundState.funds, movements: fundState.movements, expenses: spending, cash: sharedState.cash }, monthOf(today), today),
    [fundState.funds, fundState.movements, spending, sharedState.cash, today]);
  const choiceOf = (item: (typeof fundSummary.funds)[number]): FundChoice => ({ fund: item.fund, remaining: item.remaining });
  const activeFundChoices = useMemo(() => fundSummary.funds.filter((item) => !item.fund.archived).map(choiceOf), [fundSummary]);
  // Nuova spesa holds nothing saved: with the funds hidden it has none to choose. The editors get them all, to keep the one in use.
  const fundChoices = fundsEnabled ? activeFundChoices : noChoices;
  const fundNames = useMemo(() => new Map(fundState.funds.map((fund) => [fund.id, fund.name])), [fundState.funds]);
  const listFundChoices = useMemo(() => fundSummary.funds.map(choiceOf), [fundSummary]);
  const editorFundChoices = editing ? fundSummary.funds.filter((item) => !item.fund.archived || item.fund.id === editing.fund_id).map(choiceOf) : [];
  const fundsError = fundState.fundsReady ? null : fundState.error;
  // Releasing the startup cover after 4 seconds enables navigation, not incomplete form controls.
  const formLoading = starting || (!store.error && !categoryState.error && !fundsError &&
    !(store.ready && hasUsableCategorySnapshot(categoryState) && fundState.fundsReady && tripsReady));
  const usableCategories = hasUsableCategorySnapshot(categoryState);
  const formStore = useMemo(() => ({ ...store, ready: store.ready && usableCategories && fundState.fundsReady && tripsReady,
    error: store.error || categoryState.error || fundsError }), [store, usableCategories, fundState.fundsReady, tripsReady, categoryState.error, fundsError]);
  // The expenses with a detail screen of their own; a subscription payment of the Spese list opens its series.
  const oneOff = useMemo(() => occurrences.filter((item) => item.recurrence === null), [occurrences]);
  // Shared expenses: the open group, and the editor above it.
  const [groupId, setGroupId] = useState<string | null>(null);
  const [sharedEditor, setSharedEditor] = useState<SharedEditor | null>(null);
  const closeShared = () => { setSharedEditor(null); sharedState.clearError(); };
  const openShared = (editor: SharedEditor) => { sharedState.clearError(); setSharedEditor(editor); };
  // The whole debt, today; with the owner on either side the preferred fund, as in any new record, unless the expenses to give back have their own.
  const settleDebt = async (group: SyncedSharedGroup, id: string, debt: SharedDebt) => {
    const involved = debt.from === group.self_id || debt.to === group.self_id;
    const planned = debt.from === group.self_id ? repaymentFund(group, sharedState.entries) : undefined;
    const wanted = planned === undefined ? defaultFundId : planned;
    const fund = involved && fundChoices.some((choice) => choice.fund.id === wanted) ? wanted : null;
    const saved = await sharedState.saveEntry(id, { group_id: group.id, kind: 'settlement', amount_minor: debt.amount_minor, date: civilToday(), description: '',
      payer_id: debt.from, shares: [{ person_id: debt.to, amount_minor: debt.amount_minor }], category_id: null, fund_id: fund });
    if (saved) notify("Rimborso registrato.");
    return saved;
  };
  const openGroup = sharedState.groups.find((g) => g.id === groupId) ?? null;
  const sharedEntries = useMemo(() => new Map(sharedState.entries.map((e) => [e.id, e])), [sharedState.entries]);
  const sharedIds = useMemo(() => new Set(sharedState.spending.map((e) => e.id)), [sharedState.spending]);
  // The synced group on screen and the screen to join one: RoomPanel draws them, the list opens them.
  const [roomId, setRoomId] = useState('');
  const [joining, setJoining] = useState(false);
  const joinRoom = useCallback(() => setJoining(true), []);
  const saveProfile = useCallback((userName: string) => { onChangeDashboardPreferences({ userName }); announceProfile({ scope: uid, name: userName }); }, [onChangeDashboardPreferences, uid]);
  // "Aggiungi" of a group: Nuova spesa with that group already chosen (2 January 2027, on request). Each press is a new object. Coming
  // straight back, the group is open again.
  const [splitRequest, setSplitRequest] = useState<{ id: string } | null>(null);
  const addedTo = useRef<string | null>(null);
  const addTo = useCallback((id: string) => { addedTo.current = id; setSplitRequest({ id }); onNavigate('expense'); }, [onNavigate]);
  const newGroup = useCallback(() => setSharedEditor({ kind: 'group' }), []);
  // "Dividi" of Nuova spesa, in personal and synced groups. The personal mutation depends only on the store, which lasts as long as the
  // workspace; the other on the groups on screen. Left out: groups being moved and those with nobody else yet.
  const splitReady = synchronized && sharedState.ready;
  const split = useMemo(() => {
    if (!dashboardPreferences.sharedEnabled) return undefined;
    const rooms = Object.values(sharedState.rooms.rooms);
    return { groups: sharedState.groups, ready: splitReady, error: sharedState.error,
      synced: rooms.filter((room) => !roomLocked(room) && room.group.people.length > 0).map((room) => room.group), syncedReady: connected,
      pictures: new Map(rooms.map((room) => [room.group.id, room.pictures])),
      entries: { has: (id: string) => sharedEntries.has(id) || rooms.some((room) => room.entries.some((entry) => entry.id === id)) },
      save: async (id: string, data: SharedEntryData) => rooms.some((room) => room.group.id === data.group_id)
        ? sharedState.rooms.saveEntry(id, data, undefined, categoryState.categories.find((category) => category.id === data.category_id)?.label)
        : await sharedState.saveEntry(id, data) ? 'saved' : 'failed' } satisfies SplitTarget;
  }, [backend, dashboardPreferences.sharedEnabled, sharedState.groups, splitReady, sharedState.error, sharedEntries, sharedState.rooms.rooms, connected, categoryState.categories]);
  const edit = useCallback((id: string) => {
    const entry = sharedEntries.get(id);
    if (entry) setSharedEditor({ kind: 'entry', groupId: entry.group_id, record: entry });
    else setEditing(store.expenses.find((r) => r.id === id) ?? null);
  }, [store.expenses, sharedEntries]);
  // What a registered chat of "AI" became.
  const savedEntries = useMemo(() => { const ids = new Set(store.expenses.map((e) => e.id)); return { has: (id: string) => ids.has(id) || sharedEntries.has(id), open: edit }; }, [store.expenses, sharedEntries, edit]);
  // Detail screen of one expense of the Spese list (ExpenseDetail): looked up by ID among every one-off expense, not only the
  // filtered ones, so an edit that takes it out of the fund filter does not close it. Gone (deleted here or on another
  // device), or the page or view changed: it closes.
  // The same for a subscription (SubscriptionDetail), among every series, opened from Abbonamenti or from one of its payments in Spese.
  const [detailId, setDetailId] = useState<string | null>(null);
  const openDetail = useCallback((id: string) => setDetailId(id), []);
  const closeDetail = useCallback(() => setDetailId(null), []);
  const detailItem = useMemo(() => detailId ? oneOff.find((item) => item.expenseId === detailId) ?? null : null, [detailId, oneOff]);
  const [seriesId, setSeriesId] = useState<string | null>(null);
  // What is opened inside "Info" draws its whole header.
  const [infoView, setInfoView] = useState<InfoView>('page');
  const openSeries = useCallback((id: string) => setSeriesId(id), []);
  const closeSeries = useCallback(() => setSeriesId(null), []);
  // Only the change itself is written (see subscription.ts). Confirmed by the server transaction.
  // Fund filter of the Spese page (both views, the renewals card included): presentation only, the setting can turn it off.
  const [fundChoice, setFundChoice] = useState(allFunds);
  // Month of the "< mese >" bar of each view of Uscite, kept apart (4 December, on request): Abbonamenti can look a year ahead, Spese cannot,
  // so a forecast month chosen in one never shows up in the other.
  const [expenseMonth, setExpenseMonth] = useState(() => monthOf(today));
  const [subscriptionMonth, setSubscriptionMonth] = useState(() => monthOf(today));
  const fundFilterShown = fundsEnabled && fundState.funds.length > 0;
  const fundFilter = fundFilterShown ? effectiveFundFilter(fundChoice, fundState.funds.map((fund) => fund.id)) : allFunds;
  const selectedFund = fundState.funds.find((fund) => fund.id === fundFilter);
  const fundFiltered = fundFilter === noFund || selectedFund !== undefined;
  // The available months describe the archive, so a filter cannot disable navigation to another month.
  const expenseMonthLimits = useMemo(() => monthRange(spending, today, false), [spending, today]);
  const subscriptionMonthLimits = useMemo(() => monthRange(subscriptions.map((item) => item.entry), today, true), [subscriptions, today]);
  const shownSpending = useMemo(() => filterByFund(occurrences, fundFilter), [occurrences, fundFilter]);
  // Category filter of the subscriptions view (28 November, on request): narrows the list and, like Fondo, the month's renewals card.
  const [subCategoryChoice, setSubCategoryChoice] = useState(allCategories);
  const subCategory = subCategoryChoice === allCategories || categoryState.categories.some((category) => category.id === subCategoryChoice) ? subCategoryChoice : allCategories;
  const inCategory = (item: { category_id?: string | null }) => subCategory === allCategories || item.category_id === subCategory;
  const shownSubscriptions = useMemo(() => subscriptions.filter((item) => matchesFund(item.entry, fundFilter) && inCategory(item.entry)), [subscriptions, fundFilter, subCategory]);
  // The total of the month's renewals follows the month of the bar and the page's filters (fund, category).
  const shownEntries = useMemo(() => filterByFund(store.expenses, fundFilter), [store.expenses, fundFilter]);
  const renewalEntries = useMemo(() => shownEntries.filter(inCategory), [shownEntries, subCategory]);
  const renewals = useMemo(() => monthRenewals(renewalEntries, subscriptionMonth, today), [renewalEntries, subscriptionMonth, today]);
  const renewalsTotal = useMemo(() => renewals.reduce((sum, item) => sum + item.occurrence.amount_minor, 0), [renewals]);
  // `from`: today, or an earlier day chosen in the dialog to correct a cancellation that was forgotten or to reactivate on a chosen
  // day (never before the last change, never in the future). After a cancellation the payments after it stop being counted; the dialog listed them first.
  const changeStatus = async (id: string, status: SubscriptionStatus, from: string = civilToday(), restart = false) => {
    const record = store.expenses.find((r) => r.id === id);
    if (!record || !store.update || from > civilToday()) return false;
    // Reactivating also decides the calendar: from the chosen day (a new first payment) or the original one.
    const resumed = status === 'active' ? applyReactivation(record, from, restart) : null;
    const changes = resumed ? (resumed.ok ? resumed.status_changes : null) : setStatus(record.status_changes, status, from);
    if (!changes) {
      const problem = resumed ? (resumed.ok ? null : resumed.error) : statusChangeProblem(record.status_changes, status, from);
      notify(problem === 'too-many' || problem === 'calendar' ? "Troppe variazioni di stato per questo abbonamento: per continuare creane uno nuovo."
        : "Questo abbonamento ha già un cambio di stato dopo questa data.", 'error');
      return false;
    }
    const calendar = resumed?.ok ? { ...(resumed.calendar_changes ? { calendar_changes: resumed.calendar_changes } : {}), ...(resumed.schema_version ? { schema_version: resumed.schema_version } : {}) } : {};
    const saved = await store.update(record, { ...dataOf(record), status_changes: changes, ...calendar });
    if (saved) notify(status === 'cancelled' ? "Abbonamento annullato." : "Abbonamento riattivato.");
    return saved;
  };
  // Removes one payment from a subscription's history (e.g. charged because a cancellation was forgotten): only that
  // occurrence stops counting, the others keep their dates and prices.
  const removePayment = async (id: string, index: number) => {
    const record = store.expenses.find((r) => r.id === id);
    if (!record || !store.update || !record.recurrence) return false;
    const skipped = skipPayment(record.skipped_payments ?? [], index);
    // The limit is not a transient failure: retrying cannot succeed, so the confirmation closes (true) and the message explains.
    if (!skipped) { notify("Troppi pagamenti eliminati per questo abbonamento: per continuare creane uno nuovo.", 'error'); return true; }
    const saved = await store.update(record, { ...dataOf(record), skipped_payments: skipped });
    if (saved) notify("Pagamento eliminato.");
    return saved;
  };
  const prepared = usePreparedPages(!starting);
  const phone = useSizeClass() === 'compact';
  usePageWarmup(phone && prepared > 0);
  const heading = t(headings[section]);
  // Expenses and subscriptions per category, once they are loaded: a category in use is not deleted (22 November).
  // Every shared expense counts, also one the owner has no share of.
  const usedCategories = useMemo(() => store.ready && sharedState.ready ? categoryUsage([...store.expenses, ...sharedState.entries.map((e) => ({ category_id: e.category_id, recurrence: null }))]) : null,
    [store.ready, store.expenses, sharedState.ready, sharedState.entries]);
  // Checked again at the confirmation, on the latest data (the dialog keeps the action seen when it opened, so a ref): an
  // expense may have taken the category while the dialog was open.
  const latestUsage = useRef(usedCategories);
  latestUsage.current = usedCategories;
  const removeCategory = (id: string) => {
    const usage = latestUsage.current;
    const used = usage?.get(id);
    if (!usage || (used && used.expenses + used.subscriptions > 0)) { notify("La categoria è in uso: non è stata eliminata.", 'error'); return false; }
    return categoryState.deleteCategory(id);
  };
  // Seeding and "Ripristina le categorie predefinite": only the defaults missing by name are added, the rest is never touched (user's
  // request, 25 November: "deve semplicemente ripristinare le categorie standard, nient'altro"; on 24 November it also deleted the
  // categories not in use, after a confirmation: withdrawn).
  // `quiet`: the automatic seeding of a new account says nothing when it succeeds (26 November, on request: the message at the first
  // access was out of place); a failure is still reported, and the button always confirms.
  const addDefaults = async (quiet = false) => {
    const missing = missingDefaultCategories(categoryState.categories, t);
    if (missing.length === 0) { if (!quiet) notify("Le categorie predefinite ci sono già.", 'info'); return; }
    await backend.importRecords([], missing.map((c) => ({ ...c, id: crypto.randomUUID() })))
      .then(() => { if (!quiet) notify("Categorie predefinite aggiunte."); }).catch(() => notify("Categorie non aggiunte: verifica connessione o duplicati.", 'error'));
  };
  // A new account (empty archive confirmed by the server) starts with the default categories, once per browser.
  const seedAttempted = useRef(false);
  const seedable = shouldSeedDefaultCategories({ online, error,
    categories: { ready: categoryState.ready, count: categoryState.categories.length, ...categoryState.sync },
    expenses: { ready: store.ready, count: store.expenses.length, fromCache: Boolean(store.sync?.fromCache), pending: Boolean(store.sync?.pending) } });
  useEffect(() => {
    if (!seedable || seedAttempted.current) return;
    seedAttempted.current = true;
    try {
      if (localStorage.getItem(seededKey(uid))) return;
      localStorage.setItem(seededKey(uid), new Date().toISOString());
    } catch { /* Storage unavailable: the in-memory guard still prevents repeats; the explicit button remains. */ }
    void addDefaults(true);
  }, [seedable]);
  // Suggestions of "Descrizione" in Nuova spesa and in the expense editor.
  const descriptions = useMemo(() => rankDescriptions(spending, today), [spending, today]);
  const frequent = useMemo(() => frequentCategories(categoryState.categories, spending, today, categoryTiles), [categoryState.categories, spending, today]);
  // Products bought, for the expenses that registered a shopping list (shown in their details).
  const listItems = useMemo(() => new Map(store.expenses.filter((e) => e.list_id).map((e) => [e.id, e.list_items])), [store.expenses]);
  const merchantNames = useMemo(() => {
    const names = new Map(merchants.map((m) => [m.id, m.name]));
    return new Map([...store.expenses.flatMap((e) => { const name = e.merchant_id ? names.get(e.merchant_id) : undefined; return name ? [[e.id, name] as const] : []; }), ...sharedState.merchants]);
  }, [merchants, store.expenses, sharedState.merchants]);
  // Suggestions of "Esercente" in a shared expense: also the names written only in the shared ones, which are not saved merchants.
  const sharedShops = useMemo(() => {
    const saved = new Set(merchants.map((m) => m.id));
    const written = new Map([...sharedState.merchants.values()].map((name) => [merchantKey(name), name]));
    const uses = sharedState.spending.flatMap((e) => { const name = sharedState.merchants.get(e.id); return name ? [{ merchant_id: merchantKey(name), expense_date: e.expense_date }] : []; });
    return rankMerchants([...merchants.map(({ id, name }) => ({ id, name })), ...[...written].filter(([id]) => !saved.has(id)).map(([id, name]) => ({ id, name }))], [...store.expenses, ...uses], today);
  }, [merchants, sharedState.merchants, sharedState.spending, store.expenses, today]);
  // System notifications (backup reminder in the Standard mode, spending summary, renewals and budgets in both) and the Notifications page.
  const notifications = useNotifications({ scope: uid, expenses: spending, funds: shownFunds, movements: fundState.movements, categories: categoryState.categories,
    ready: !starting && store.ready && categoryState.ready && (fundState.ready || fundState.error !== null), archive: localArchive, timeZone: dashboardPreferences.timeZone });
  // The welcome tour: by itself at the first start, once the first page is in place; then from Impostazioni.
  const [tour, setTour] = useState(() => !dashboardPreferences.tourSeen);
  const closeTour = useCallback(() => { setTour(false); onChangeDashboardPreferences({ tourSeen: true }); }, [onChangeDashboardPreferences]);
  const [exporting, setExporting] = useState(false);
  const exportFromReminder = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const at = await downloadBackup(backend);
      notify("Backup completo esportato.");
      notifications.backupDownloaded(at);
    } catch (reason) { notify(message(reason), 'error'); } finally { setExporting(false); }
  };
  // A system notification tapped: its page opens.
  const [opened, setOpened] = useState<OpenedNotification | null>(null);
  // A renewal reminder leads to the subscriptions themselves (Spese, Abbonamenti), a budget notice to the funds; the other kinds to the Notifications page.
  useEffect(() => onNotificationOpened((next) => {
    if (next.kind === 'renewal') { setListView('subscriptions'); onNavigate('list'); return; }
    if (next.kind === 'budget') { onNavigate(fundsEnabled ? 'funds' : 'list'); return; }
    setOpened(next); onNavigate('notifications');
  }), [onNavigate]);
  // A prefill link (`#nuova?importo=…`, domain/prefillLink.ts): "Nuova spesa" opens and the form fills the fields once its data
  // is ready. Each link is a new object, so the same link opened twice fills the form twice.
  const [prefill, setPrefill] = useState<PrefillLink | null>(null);
  useEffect(() => onPrefillLink((link) => { setPrefill(link); onNavigate('expense'); }), [onNavigate]);
  const detailShown = (shownTrip !== null || section === 'funds' || (section === 'list' && listView === 'expenses')) && !starting ? detailItem : null;
  useEffect(() => { if (detailId && !detailShown) setDetailId(null); }, [detailId, detailShown]);
  const funds = fundState.funds;
  const sharedOf = useCallback((id: string) => {
    const entry = sharedEntries.get(id);
    const group = entry && sharedState.groups.find((g) => g.id === entry.group_id);
    return entry && group ? { entry, group } : undefined;
  }, [sharedEntries, sharedState.groups]);
  // What opens from the transactions of a fund. The money of a synced group changes in the group, where the people are.
  const syncedOf = useCallback((id: string) => {
    for (const lines of Object.values(sharedState.rooms.lines)) {
      const line = lines.find((item) => item.entry.id === id);
      if (!line) continue;
      const room = sharedState.rooms.rooms[line.entry.group_id];
      const entry = room?.entries.find((item) => item.id === line.source);
      return room && entry ? { entry, group: room.group } : undefined;
    }
    return undefined;
  }, [sharedState.rooms.lines, sharedState.rooms.rooms]);
  const openRoom = useCallback((id: string) => { setListView('shared'); setRoomId(id); onNavigate('list'); }, [onNavigate]);
  const entryActions = useMemo(() => ({ merchants: merchantNames, onOpenExpense: openDetail, onOpenSeries: openSeries,
    sharedOf: (id: string) => {
      const own = sharedOf(id);
      if (own) {
        const record = sharedEntries.get(id)!;
        return { ...own, onEdit: () => { sharedState.clearError(); setSharedEditor({ kind: record.kind === 'expense' ? 'entry' : 'settlement', groupId: record.group_id, record }); } };
      }
      const synced = syncedOf(id);
      return synced && { ...synced, onOpenGroup: sharedEnabled ? () => openRoom(synced.group.id) : undefined };
    } }), [merchantNames, openDetail, openSeries, sharedOf, sharedEntries, syncedOf, sharedEnabled, openRoom]);
  const detailRoom = section === 'funds' && sharedEnabled && detailShown ? syncedOf(detailShown.expenseId)?.group.id : undefined;
  const tripOf = useCallback((id: string) => {
    const record = store.expenses.find((expense) => expense.id === id);
    return { trip: record?.trip_id ? trips.find((trip) => trip.id === record.trip_id)?.name : undefined, original: record?.original };
  }, [store.expenses, trips]);
  // The fund that will give back a share somebody else paid: the derived expense has none, because no money has moved yet.
  const repayOf = useCallback((id: string) => {
    const own = sharedOf(id);
    if (own) return own.entry.payer_id === own.group.self_id ? undefined : { fund_id: own.entry.fund_id };
    const line = Object.values(sharedState.rooms.lines).flat().find((item) => item.entry.id === id);
    return line && paidByOthers(line) ? { fund_id: line.entry.fund_id } : undefined;
  }, [sharedOf, sharedState.rooms.lines]);
  const repayFundId = detailShown ? repayOf(detailShown.expenseId)?.fund_id : undefined;
  const expenseDetail = useMemo<ExpenseDetailValue | null>(() => detailShown && {
    item: detailShown, category: categoryState.categories.find((c) => c.id === detailShown.category_id),
    fund: fundsEnabled && funds.length > 0 ? funds.find((f) => f.id === (repayFundId === undefined ? detailShown.fund_id : repayFundId)) ?? null : undefined,
    repay: repayFundId !== undefined,
    merchant: merchantNames.get(detailShown.expenseId), products: listItems.get(detailShown.expenseId),
    pending: store.pendingIds?.has(detailShown.expenseId) ?? false, shared: sharedOf(detailShown.expenseId),
    ...tripOf(detailShown.expenseId),
  }, [detailShown, repayFundId, categoryState.categories, funds, fundsEnabled, merchantNames, listItems, store.pendingIds, sharedOf, tripOf]);
  const seriesShown = (section === 'funds' || (section === 'list' && listView !== 'shared')) && !starting && seriesId
    ? subscriptions.find((item) => item.entry.id === seriesId) ?? null : null;
  useEffect(() => { if (seriesId && !seriesShown) setSeriesId(null); }, [seriesId, seriesShown]);
  const seriesDetail = useMemo<SubscriptionDetailValue | null>(() => seriesShown && {
    summary: seriesShown, category: categoryState.categories.find((c) => c.id === seriesShown.entry.category_id),
    fund: fundsEnabled && funds.length > 0 ? funds.find((f) => f.id === seriesShown.entry.fund_id) ?? null : undefined,
    merchant: merchantNames.get(seriesShown.entry.id),
  }, [seriesShown, categoryState.categories, funds, fundsEnabled, merchantNames]);
  // The pages that stay mounted are elements kept between renders: `Sections` renders at every page change, and a new element would render
  // the hidden pages again each time (docs/avvio-prestazioni.md, "Cambio pagina"). They change only with their own data.
  const resetFund = useCallback(() => setFundChoice(allFunds), []);
  const fundFilterRow = useMemo(() => fundFilterShown ? <FundFilter funds={fundState.funds} value={fundFilter} onChange={setFundChoice} style={styles.fundFilter} large={false} grouped /> : undefined,
    [fundFilterShown, fundState.funds, fundFilter]);
  const { requestCount } = sharedState.rooms;
  const outgoings = useMemo(() => (
    <View {...warmPage(0)} style={styles.list}>
      {(sharedEnabled || subscriptionsEnabled) && <SegmentedButtons label={t("Vista della pagina Uscite")} value={listView} onChange={setListView}
        options={listViews.filter((view) => (sharedEnabled || view.value !== 'shared') && (subscriptionsEnabled || view.value !== 'subscriptions')).map((view) => {
          const label = t(view.label);
          // Requests to join the groups hosted here, seen without opening them.
          return view.value === 'shared' && requestCount > 0
            ? { value: view.value, label: `${label} (${requestCount})`, accessibilityLabel: `${label}, ${pendingRequests(requestCount, t)}` } : { value: view.value, label };
        })} />}
      {/* The fund filter is a row of the "Filtri" panel at every size (29 November, on request: the desktop toolbar was dropped). */}
      {listView === 'expenses' && <ExpenseList summaryPart={dashboardPreferences.tripCard && underway.length ? <TripRows trips={underway} expenses={tripExpenses} today={today} onOpen={openFromOutgoings} onOpenAll={onTrips} /> : undefined} onResetFund={resetFund} month={expenseMonth} monthLimits={expenseMonthLimits} onMonth={setExpenseMonth} today={today} fundFiltered={fundFiltered}
        fundFilter={fundFilterRow} occurrences={shownSpending} categories={categoryState.categories} error={error} onOpen={openDetail} onOpenSeries={openSeries} listItems={listItems} merchantNames={merchantNames} pendingIds={store.pendingIds} sharedIds={sharedIds} tripNotes={tripNotes}
        emptyLabel={fundFilter === allFunds ? undefined : "Nessuna spesa per questo fondo."} />}
      {listView === 'subscriptions' && <>
        <SubscriptionList merchantNames={merchantNames} showCancelled={dashboardPreferences.showCancelledSubscriptions} onResetFund={resetFund} renewals={renewals} renewalsTotal={renewalsTotal} month={subscriptionMonth} monthLimits={subscriptionMonthLimits} onMonth={setSubscriptionMonth} today={today} categoryFilter={subCategory} onCategoryFilter={setSubCategoryChoice} fundFiltered={fundFiltered} fundFilter={fundFilterRow} subscriptions={shownSubscriptions} emptyLabel={fundFilter !== allFunds ? "Nessun abbonamento per questo fondo." : subCategory !== allCategories ? "Nessun abbonamento in questa categoria." : undefined} categories={categoryState.categories} error={error}
          onOpen={openSeries} />
      </>}
      {listView === 'shared' && <><SharedPage rooms={sharedState.rooms.rooms} groups={sharedState.groups} entries={sharedState.entries} ready={sharedState.ready} error={sharedState.error} canWrite={synchronized}
        onOpen={setGroupId} onOpenRoom={setRoomId} onNew={newGroup} onJoin={joinRoom} />
        <Suspense fallback={null}><RoomPanel onAdd={addTo} selected={roomId} select={setRoomId} joining={joining} join={setJoining} profile={dashboardPreferences.userName} saveProfile={saveProfile} createCategory={(id, label) => backend.saveCategory(id, label, null)} state={sharedState.rooms} merchants={sharedShops} categories={categoryState.categories} funds={fundChoices} allFunds={listFundChoices} defaultFundId={defaultFundId} /></Suspense></>}
    </View>
  ), [t, sharedState.rooms, sharedShops, roomId, joining, joinRoom, addTo, saveProfile, fundChoices, listFundChoices, defaultFundId, listView, sharedEnabled, subscriptionsEnabled, dashboardPreferences.userName, onChangeDashboardPreferences, dashboardPreferences.tripCard, resetFund, expenseMonth, expenseMonthLimits, today, fundFiltered, fundFilterRow, shownSpending, categoryState.categories, error, openDetail,
    listItems, merchantNames, store.pendingIds, fundFilter, dashboardPreferences.showCancelledSubscriptions, renewals, renewalsTotal, subscriptionMonth,
    subscriptionMonthLimits, subCategory, shownSubscriptions, openSeries, sharedIds, sharedState.groups, sharedState.entries, sharedState.ready, sharedState.error, synchronized, newGroup, underway, tripExpenses, tripNotes, openFromOutgoings, onTrips]);
  const backupShown = section === 'backup' && !starting;
  const { backupDownloaded } = notifications;
  // A new identity whenever the data of the archive changes: the restore summary left open is computed again.
  const archive = useMemo(() => ({}), [store.expenses, categoryState.categories, fundState.funds, fundState.movements, listState.lists, listState.items,
    merchants, templateState.templates, receiptState.receipts, sharedState.groups, sharedState.entries, trips]);
  // The tiles of the page side by side from medium, wrapping, one column on phones (27 November, on request).
  const backupPage = useMemo(() => (
    <ListGrid>
      {typeof storage === 'function' ? storage({ backend, enabled: synchronized, shown: backupShown, archive }) : storage}
      <BackupActions backend={backend} enabled={synchronized} archive={archive} onBackupDownloaded={backupDownloaded} scope={uid} />
      {/* At the foot of the page, as in the others (26 December, on request). */}
      <TipNote id="backup.regular" icon={iconShapes.shieldCheck} text={t("Effettuare periodicamente un backup protegge lo storico delle proprie transazioni.")} />
    </ListGrid>
  ), [t, storage, backend, uid, synchronized, archive, backupShown, backupDownloaded]);
  // The open group closes with its page, or when it is deleted (here or on another device).
  const sharedShown = section === 'list' && listView === 'shared' && !starting;
  const groupShown = sharedShown ? openGroup : null;
  // Only on leaving the page: in Avanzata a group just created is confirmed before it reaches the list, and opens when it does.
  useEffect(() => {
    if (!sharedShown) { setGroupId(null); setRoomId(''); }
    else if (addedTo.current) { if (sharedState.groups.some((g) => g.id === addedTo.current)) setGroupId(addedTo.current); else setRoomId(addedTo.current); }
    if (section !== 'expense') addedTo.current = null;
  }, [sharedShown, section]);
  const sharedFunds = (current?: string | null) => fundSummary.funds.filter((item) => !item.fund.archived || item.fund.id === current).map(choiceOf);
  const listNote = editing?.list_id ? (listState.lists.some((l) => l.id === editing.list_id && l.expense_id === editing.id) ? 'linked' : 'unlinked') : undefined;
  return <FundsShownContext.Provider value={fundsEnabled}>
    {/* The Lists page draws its own header (the open list's name is the title), as do Settings and Funds (once loaded). */}
    {section !== 'lists' && section !== 'settings' && (section !== 'funds' || starting) && !shownTrip && !(section === 'info' && infoView === 'inside') && <PageHeader title={heading}
      action={section === 'categories' || section === 'trips' || section === 'receipts' || section === 'backup' || section === 'merchants' || (section === 'info' && infoView === 'page') || section === 'notifications' ? (
        <DoneButton onPress={onDone} />
      ) : wideForm && formOpen ? <div ref={setShortcutSlot} style={{ display: 'flex', flexShrink: 0, width: chosenWidth }} /> : undefined} />}
    {!!store.recovery?.length && (
      <Card style={[styles.alert, { backgroundColor: theme.colors.errorContainer }]}>
        <Text accessibilityRole="alert" style={{ color: theme.colors.onErrorContainer }}>{store.recovery.length === 1 ? t("Una spesa in attesa non risulta confermata") : t("{p0} spese in attesa non risultano confermate", { p0: store.recovery.length })} {t(" sul server. Scaricane una copia prima di chiudere o uscire.")}</Text>
        <View style={styles.start}>
          <Button mode="contained" buttonColor={theme.colors.error} textColor={theme.colors.onError} onPress={() => void download('nummo-spese-da-recuperare.json', recoveryBackup(store.recovery!, currencyState.currency, categoryState.saved, merchants), 'application/json')
            .then((outcome) => { const unsaved = unsavedReason(outcome); if (unsaved) notify(unsaved, 'error'); }, (reason) => notify(message(reason), 'error'))}>{t("Scarica spese da recuperare")}</Button>
        </View>
      </Card>
    )}
    {backend.kind === 'firestore' && backendMode === 'hybrid' && firestoreEmulator && (
      <HybridConnectionNotice waiting={!synchronized && !error} endpoint={firestoreEmulator} />
    )}
    {starting && section !== 'expense' && <View style={styles.starting}><Spinner label={t("Caricamento dei dati")} /></View>}
    {/* The form stays mounted at full size (labels measured, draft kept, title in place) while the first data arrives; it is only invisible. */}
    <View style={formOpen ? styles.grow : styles.hidden}>
      {formLoading && formOpen && <View style={styles.startingOverlay}><Spinner label={t("Caricamento dei dati")} /></View>}
      <div data-new-expense inert={formLoading || !formOpen} aria-hidden={formLoading || !formOpen || undefined} style={{ display: 'flex', flexDirection: 'column', flexGrow: 1, visibility: formLoading ? 'hidden' : 'visible' }}>
        <ExpenseForm wide={wideForm} shortcutSlot={formLoading ? null : shortcutSlot} frequentCategories={frequent} scope={uid} backend={backend} synchronized={synchronized} categories={categoryState.categories} fundChoices={fundChoices} fundNames={fundNames} defaultFundId={defaultFundId} onFunds={fundsEnabled ? openFunds : undefined}
          defaultCategoryId={preferred.expense} store={formStore} merchants={merchants} descriptions={descriptions} prefill={prefill}
          split={split} splitRequest={splitRequest} trips={activeTrips} tripRequest={tripRequest} tripPreselected={dashboardPreferences.tripPreselected} subscriptions={dashboardPreferences.subscriptionsEnabled} shown={activeTrips.length > 0 && formOpen} today={today} savedEntries={savedEntries} onAiSettings={openAiSettings}
          templates={templatesShown && templateState.templates.length > 0 ? templateState.templates : undefined}
          templatesPending={templatesShown && !templateState.ready && !templateState.error} />
      </div>
    </View>
    <VisitedSection active={section === 'list' && !starting} prepared={prepared > 0}>{outgoings}</VisitedSection>
    {/* Preserve import previews and in-flight actions when leaving this page; no reads until an explicit action. */}
    <View style={section === 'backup' && !starting ? styles.backupPage : styles.hidden}>
      {backupPage}
    </View>
    {/* Before the editor: opened from the detail, the editor's portal mounts later and stays above it. */}
    <ExpenseDetail value={expenseDetail} backLabel={shownTrip ? t("Torna al viaggio") : section === 'funds' ? t("Torna alle transazioni") : t("Torna alle uscite")} onClose={closeDetail} onOpenGroup={detailRoom ? () => openRoom(detailRoom) : undefined} onEdit={sharedState.rooms.spending.some(e => e.id === detailShown?.expenseId) ? undefined : edit} />
    <SubscriptionDetail value={seriesDetail} backLabel={section === 'funds' ? t("Torna alle transazioni") : listView === 'expenses' ? t("Torna alle uscite") : t("Torna agli abbonamenti")} onClose={closeSeries} canChange={synchronized && Boolean(store.update)} today={today}
      onEdit={edit} onSetStatus={changeStatus} onRemovePayment={removePayment} />
    {editing && <ExpenseEditor record={editing} categories={categoryState.categories} store={store} close={() => setEditing(null)} trips={trips.filter((trip) => !trip.archived || trip.id === editing.trip_id)} fundChoices={editorFundChoices} listNote={listNote} merchants={merchants} descriptions={descriptions} />}
    {groupShown && <SharedGroupDetail group={groupShown} entries={sharedState.entries} categories={categoryState.categories} canWrite={synchronized && sharedState.ready} error={sharedEditor ? null : sharedState.error} onClose={() => { setGroupId(null); sharedState.clearError(); }}
      onAdd={() => addTo(groupShown.id)} onEdit={() => openShared({ kind: 'group', groupId: groupShown.id })}
      onSettle={(id, debt) => settleDebt(groupShown, id, debt)}
      onOpen={(record) => openShared(record.kind === 'expense' ? { kind: 'entry', groupId: record.group_id, record } : { kind: 'settlement', groupId: record.group_id, record })} />}
    {sharedEditor && <SharedEditors merchants={sharedShops} editor={sharedEditor} remote={sharedState} ready={synchronized && sharedState.ready} categories={categoryState.categories}
      fundChoices={sharedFunds(sharedEditor.kind !== 'group' ? sharedEditor.record.fund_id : null)} defaultFundId={defaultFundId} descriptions={descriptions} notify={notify} close={closeShared}
      profile={dashboardPreferences.userName} saveProfile={saveProfile} onHosted={setRoomId}
      onCreated={(id) => { if (sharedEditor.kind === 'group') setGroupId(id); }} />}
    {dashboardPreferences.listsEnabled && <VisitedSection active={section === 'lists' && !starting} prepared={prepared > 3}><ListsPage remote={listState} categories={categoryState.categories} defaultCategoryId={preferred.list} expenses={store.expenses}
      fundChoices={listFundChoices} defaultFundId={defaultFundId} canRegister={synchronized && listState.ready} notify={notify}
      showArchivedLists={dashboardPreferences.showArchivedLists} defaultUnchecked={dashboardPreferences.listUnchecked} defaultTotalMode={dashboardPreferences.listTotalMode} /></VisitedSection>}
    {fundsEnabled && <VisitedSection active={section === 'funds' && !starting} prepared={prepared > 2}><FundsPage remote={fundState} expenses={store.expenses} spending={spending} cash={sharedState.cash} sharedReady={sharedState.ready} today={today} canWrite={synchronized}
      defaultFundId={defaultFundId} onFundArchived={clearArchivedFund} notify={notify} entryActions={entryActions}
      showArchivedFunds={dashboardPreferences.showArchivedFunds} /></VisitedSection>}
    <VisitedSection active={section === 'dashboard' && !starting} prepared={prepared > 1}><Dashboard occurrences={occurrences} categories={categoryState.categories} funds={shownFunds}
      preferences={dashboardPreferences} onChangePreferences={onChangeDashboardPreferences} /></VisitedSection>
    <CurrencyWelcome visible={currencyStep === 'ask' && !starting} onSave={currencyState.save} onClose={closeCurrency} />
    <WelcomeTour visible={tour && currencyStep === 'done' && !starting && !formLoading && !error} onClose={closeTour} push={notifications.push}
      showTips={dashboardPreferences.showTips} onShowTips={(showTips) => onChangeDashboardPreferences({ showTips })} />
    {backend.kind === 'firestore' && <ProfileOffer uid={uid} ready={!tour && currencyStep === 'done' && !starting && !formLoading && !error} />}
    {section === 'settings' && !starting && renderSettings?.(onDone,
      <>
        <TourSettings push={notifications.push} onOpenNotifications={() => onNavigate('notifications')} onReplay={() => setTour(true)} />
        {preferredError && <Text accessibilityRole="alert" style={{ color: theme.colors.error }}>{t(preferredError)}</Text>}
        <CurrencyCard locked={amounts} available={synchronized && currencyState.confirmed} onSave={currencyState.save}
          restart={<CurrencyRestart store={backend} scope={uid} save={saveBackup} onBackupDownloaded={notifications.backupDownloaded} />} />
        <PreferredCategoriesCard categories={categoryState.categories} value={preferred} onChange={changePreferred} />
        {fundsEnabled && <PreferredFundCard funds={fundState.funds.filter((fund) => !fund.archived)}
          value={defaultFundId} onChange={(fund) => changePreferred({ fund })} />}
      </>, () => changePreferred(emptyPreferredDefaults))}
    {section === 'notifications' && !starting && <NotificationsPage fundsShown={fundsEnabled} notifications={notifications} categories={categoryState.categories} funds={shownFunds} opened={opened} onCloseOpened={() => setOpened(null)} timeFormat={dashboardPreferences.timeFormat} timeZone={dashboardPreferences.timeZone}
      exporting={exporting} onExport={() => void exportFromReminder()} />}
    {section === 'trips' && !starting && (shownTrip
      ? <TripDetail key={shownTrip.id} trip={shownTrip} expenses={tripExpenses.get(shownTrip.id) ?? []} occurrences={occurrences} categories={categoryState.categories} funds={shownFunds} today={today} showTrend={dashboardPreferences.dashboardTrend} canWrite={canWriteTrips}
        error={tripEditor ? null : tripState.error} onBack={leaveTrip} onOpen={openDetail} onEdit={() => { tripState.clearError(); setTripEditor('open'); }}
        onArchive={async (archived, conclude) => {
          if (!await tripState.save(shownTrip.id, { ...tripFields(shownTrip), archived, ...(conclude ? { end_date: today } : {}) }, shownTrip)) return;
          notify(conclude ? "Viaggio concluso e archiviato." : archived ? "Viaggio archiviato." : "Viaggio ripristinato.");
          if (archived) leaveTrip();
        }} />
      : <TripsPage trips={trips} expenses={tripExpenses} today={today} ready={tripState.ready} error={tripEditor ? null : tripState.error} canWrite={canWriteTrips}
        onOpen={(id) => onTrip({ id })} onNew={() => { tripState.clearError(); setTripEditor('new'); }} />)}
    {section === 'trips' && tripEditor && !starting && (tripEditor === 'new' || shownTrip) && <TripEditors trip={tripEditor === 'open' ? shownTrip : null} remote={tripState} ready={canWriteTrips}
      used={tripEditor === 'open' && shownTrip !== null && (tripExpenses.get(shownTrip.id)?.length ?? 0) > 0} notify={notify} close={closeTripEditor} onCreated={(id) => onTrip({ id })} onRemoved={() => { closeTripEditor(); leaveTrip(); }} />}
    {section === 'receipts' && !starting && <ReceiptsPage view={receiptsView} onView={setReceiptsView} backend={backend} remote={receiptState} expenses={store} categories={categoryState.categories} />}
    {section === 'info' && <InfoPage onViewChange={setInfoView} />}
    {section === 'merchants' && !starting && <MerchantsPage merchants={merchants} backend={backend} canWrite={synchronized} notify={notify} />}
    {section === 'categories' && !starting && <>
      <SegmentedButtons label={t("Categorie & templates")} value={categoryView} onChange={setCategoryView}
        options={[{ value: 'categories', label: t("Categorie"), icon: iconShapes.tag }, { value: 'templates', label: t("Templates"), icon: iconShapes.template }]} />
      {categoryView === 'templates' && <FeaturePage on={templatesShown} note={t("I templates sono disattivati: Nuova spesa non li propone.")} onEnable={() => onChangeDashboardPreferences({ templatesShown: true })}><TemplatesPage remote={templateState} categories={categoryState.categories} fundChoices={activeFundChoices}
      fundNames={fundNames} merchants={merchants} /></FeaturePage>}
      {categoryView === 'categories' && <CategorySettings categories={categoryState.categories} error={categoryState.error} ready={categoryState.ready && online}
        usage={usedCategories} onCreate={categoryState.createCategory} onDelete={removeCategory} onUpdate={categoryState.updateCategory}
        notify={notify}
        onResetDefaults={() => addDefaults()} canAddDefaults={synchronized && categoryState.ready} />}
    </>}
  </FundsShownContext.Provider>;
}

// The record is the one the editor opened: a newer one is a conflict.
function TripEditors({ trip, remote, used, ready, notify, close, onCreated, onRemoved }: { trip: RemoteTrips['trips'][number] | null; remote: RemoteTrips; used: boolean; ready: boolean;
  notify: ReturnType<typeof useSnackbar>; close: () => void; onCreated: (id: string) => void; onRemoved: () => void }) {
  const [record] = useState(trip ?? undefined);
  return <TripEditor record={record} used={used} ready={ready} error={remote.error} close={close}
    onSave={async (id, data) => {
      const saved = await remote.save(id, data, record);
      if (saved) { notify(record ? "Viaggio aggiornato." : "Viaggio creato."); if (!record) onCreated(id); }
      return saved;
    }}
    onDelete={record && (async () => { const done = await remote.remove(record); if (done) { notify("Viaggio eliminato."); onRemoved(); } return done; })} />;
}

const noChoices: readonly FundChoice[] = [];
const noFunds: RemoteFunds['funds'] = [];
type SharedEditor = { kind: 'group'; groupId?: string } | { kind: 'entry'; groupId: string; record: SyncedSharedEntry }
  | { kind: 'settlement'; groupId: string; record: SyncedSharedEntry };

// The editors of the shared expenses with their messages. The record is the one the editor opened: a newer one is a conflict.
function SharedEditors({ editor, remote, ready, notify, close, onCreated, profile, saveProfile, onHosted, ...form }: {
  profile: string; saveProfile: (name: string) => void; onHosted: (id: string) => void;
  editor: SharedEditor; remote: RemoteShared; ready: boolean; notify: ReturnType<typeof useSnackbar>; close: () => void; onCreated: (id: string) => void;
  categories: readonly Category[]; fundChoices: readonly FundChoice[]; defaultFundId: string; descriptions: ReturnType<typeof rankDescriptions>; merchants: readonly RankedMerchant[];
}) {
  const [group] = useState(() => remote.groups.find((g) => g.id === editor.groupId));
  const { currency } = useI18n();
  const base = { ready, error: remote.error, close };
  // Firebase is loaded only here, in Avanzata: Standard cannot host.
  const host = async (id: string, self: string, name: string, who: string) => {
    try {
      const [{ hostRoom }, { getDatabase }] = await Promise.all([import('../../services/rooms'), import('../../services/firebase')]);
      await hostRoom(getDatabase(), id, self, name, currency, who);
    } catch { return false; }
    notify("Gruppo creato."); onHosted(id);
    return true;
  };
  if (editor.kind === 'group') return <SharedGroupEditor {...base} record={group} entries={remote.entries} syncing={{ profile, saveProfile, host: remote.rooms.host ? host : undefined }}
    onSave={async (id, data) => {
      const saved = await remote.saveGroup(id, data, group);
      if (saved) { notify(group ? "Gruppo aggiornato." : "Gruppo creato."); if (!group) onCreated(id); }
      return saved;
    }}
    onDelete={group && (async () => { const done = await remote.removeGroup(group); if (done) { notify("Gruppo eliminato."); close(); } return done; })} />;
  // As it is now: somebody may join a group while one of its entries is open.
  const shown = remote.groups.find((g) => g.id === editor.groupId) ?? group;
  if (!shown) return null;
  const { record } = editor;
  const expense = editor.kind === 'entry';
  const save = async (id: string, data: Parameters<RemoteShared['saveEntry']>[1]) => {
    const saved = await remote.saveEntry(id, data, record);
    if (saved) notify(expense ? "Spesa condivisa aggiornata." : "Rimborso aggiornato.");
    return saved;
  };
  const remove = async (repayments: readonly SyncedSharedEntry[] = []) => { const done = await remote.removeEntry(record, repayments); if (done) { notify(!expense ? "Rimborso eliminato." : repayments.length > 0 ? "Spesa e rimborsi eliminati." : "Spesa condivisa eliminata."); close(); } return done; };
  if (editor.kind === 'entry') return <SharedEntryEditor {...base} {...form} group={shown} record={record} entries={remote.entries} onSave={save} onDelete={remove} />;
  return <SettlementEditor {...base} fundChoices={form.fundChoices} group={shown} record={editor.record} onSave={save} onDelete={() => remove()} />;
}

// Once the first page is in use, the destinations are drawn hidden one at a time while the browser is idle: the first visit of a page
// took several times as long as the next ones (docs/avvio-prestazioni.md, "Cambio pagina"). Never during startup.
// Soon after the form is on screen (29 December, user's video): with the 1.5 s of before, a tap on Uscite within the first second found
// nothing ready and the page stuttered in.
const prepareAfterMs = 150, prepareGapMs = 50, preparedPages = 4;
function usePreparedPages(started: boolean): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!started || count >= preparedPages) return undefined;
    let idle = 0;
    const next = () => setCount(count + 1); // the hidden page itself is drawn at React's lowest priority: a tap goes first
    const timer = setTimeout(() => { if (typeof requestIdleCallback === 'function') idle = requestIdleCallback(next); else next(); }, count === 0 ? prepareAfterMs : prepareGapMs);
    return () => { clearTimeout(timer); if (idle) cancelIdleCallback(idle); };
  }, [started, count]);
  return count;
}

// Mounted on the first visit, or earlier when `prepared`. Hidden activities preserve the page's state/DOM while suspending effects and
// portals; the UID-keyed workspace still discards everything on account change.
function VisitedSection({ active, prepared, children }: { active: boolean; prepared: boolean; children: ReactNode }) {
  const [visited, setVisited] = useState(active);
  useEffect(() => { if (active) setVisited(true); }, [active]);
  return active || visited || prepared ? <Activity mode={active ? 'visible' : 'hidden'}>{children}</Activity> : null;
}

const styles = StyleSheet.create({
  // Pages fill the main area; the shell does not cap their width.
  list: { width: '100%', gap: layout.sectionGap },
  hidden: { display: 'none' },
  fundFilter: { alignSelf: 'stretch' },
  backupPage: { gap: layout.sectionGap },
  starting: { alignItems: 'center', padding: spacing.xxl },
  startingOverlay: { position: 'absolute', top: spacing.xxl, left: 0, right: 0, alignItems: 'center', zIndex: 1 },
  grow: { flexGrow: 1 },
  avatarSlot: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  avatarDot: { width: 36, height: 36, borderRadius: 18 },
  alert: { padding: spacing.lg, borderRadius: radius.card },
  start: { alignSelf: 'flex-start' },
});
