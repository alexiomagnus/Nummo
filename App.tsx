import { cacheCleanupMessage, readCacheCleanupNotice, writeCacheCleanupNotice } from './src/services/cacheCleanupNotice';
import { AppDialog } from './src/components/AppDialog';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { StyleSheet, View, useColorScheme } from 'react-native';
import { IconButton, PaperProvider, Text } from 'react-native-paper';
import { Portal } from './src/components/Portal';
import { Spinner } from './src/components/Spinner';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AccountMenu } from './src/components/AccountMenu';
import { AppShell } from './src/components/AppShell';
import { Button } from './src/components/Button';
import { Card } from './src/components/Card';
import { IconStyleProvider } from './src/components/CategoryGlyph';
import { TipsProvider } from './src/components/Tips';
import type { TipId } from './src/components/tipIds';
import { HapticsProvider } from './src/components/Haptics';
import { InviteNotice } from './src/features/shared/InviteNotice';
import { AppUpdateCheck } from './src/features/update/AppUpdateCheck';
import { ThemeIcon } from './src/components/ThemeIcon';
import type { Preferences } from './src/features/settings/preferences';
import { SettingsPage } from './src/features/settings/SettingsPage';
import { usePreferences } from './src/features/settings/usePreferences';
import { afterReveal, nightModeDelay, switchTheme, themeControl, themeFading, themeSettle } from './src/theme/themeTransition';
import { setSystemColors } from './src/theme/palette';
import { watchUiScale } from './src/theme/uiScale';
import { androidBridge, androidSystemColors } from './src/services/androidApp';
import { OrbsProvider } from './src/components/Orbs';
import { goHome, leaveGuide } from './src/features/session/SignIn';
import { readSessionHint } from './src/services/sessionHint';
import { DataWorkspace, StartupWorkspace, startSection } from './src/features/workspace/Workspace';
import { fillDiv, SettingsButton, StartupCover, type ModeProps } from './src/features/storage/ModeChrome';
import { ModeChoice } from './src/features/storage/ModeChoice';
import { useBackLayer } from './src/components/BackNavigation';
import { StandardAvatar, type ProfileScope } from './src/features/settings/ProfileImageCard';
import { AppLockScreen } from './src/features/lock/AppLock';
import { backLevels } from './src/theme/backStack';
import { StandardStorage } from './src/features/storage/StorageSection';
import { useStorageProtection } from './src/features/storage/useStorageProtection';
import { openLocalDatabase } from './src/services/localDatabase';
import { createLocalStore, type LocalStore } from './src/services/localStore';
import { initialStorageMode, readStorageMode, writeStorageMode, type StorageMode } from './src/services/storageMode';
import { GlobalStyle } from './src/theme/GlobalStyle';
import { initialSafeAreaMetrics } from './src/theme/initialMetrics';
import { createTheme } from './src/theme/theme';
import { spacing } from './src/theme/tokens';
import { useReducedMotion, useSizeClass } from './src/theme/useSizeClass';
import { FastScrollProvider } from './src/components/FastScrollbar';
import { I18nProvider, useI18n } from './src/i18n/I18nProvider';

const localProfile: ProfileScope = { scope: 'local', googlePhoto: null };
// Standard (this device) or Advanced (Firebase): the saved choice, or Firebase for a browser that was already using it.
const startMode = initialStorageMode(readStorageMode(), readSessionHint());
let loadedAdvanced: ComponentType<ModeProps> | undefined;
let advancedModule: Promise<{ default: ComponentType<ModeProps> }> | undefined;
function loadAdvanced() {
  return advancedModule ??= import('./src/features/storage/AdvancedRoot').then((module) => {
    loadedAdvanced = module.default;
    return module;
  });
}
// On a saved Advanced session, start fetching its code before the first render.
if (startMode === 'advanced') void loadAdvanced().catch(() => {});

// Material You: the phone's palettes, read once before the first render (Android app 0.3.11+; null elsewhere).
setSystemColors(androidSystemColors());

export default function App() {
  const systemScheme = useColorScheme();
  const reduceMotion = useReducedMotion();
  const desktop = useSizeClass() === 'expanded';
  const [preferences, updatePreferences, resetPreferences] = usePreferences();
  // In the Android app the scheme follows Nummo's own theme (setThemeMode), so with "Chiaro" the phone looks light whatever it is:
  // its real theme arrives only after "Sistema" is chosen. `systemDark` is the one on the page; a different one is shown below.
  const schemeDark = systemScheme === 'dark';
  const [systemDark, setSystemDark] = useState(schemeDark);
  const dark = preferences.theme === 'system' ? systemDark : preferences.theme === 'dark';
  // The phone's own theme, as last confirmed under "Sistema" (null until then): choosing "Sistema" changes the page at once instead of
  // waiting for the phone's answer. A phone that changed in the meantime is corrected by the effect below.
  const phoneDark = useRef(preferences.theme === 'system' ? schemeDark : null);
  const { accent, colorMode, font, amoled, background, backgroundIntensity } = preferences;
  const backgroundAnimation = useMemo(() => ({ kind: background, intensity: backgroundIntensity, idleStop: preferences.backgroundIdleStop }), [background, backgroundIntensity, preferences.backgroundIdleStop]);
  // The interface scale (theme/uiScale.ts): the viewport tag, again when the screen turns.
  useEffect(() => watchUiScale(preferences.uiScale), [preferences.uiScale]);
  const theme = useMemo(() => createTheme(dark, reduceMotion, { accent, colorMode, font, amoled }), [dark, reduceMotion, accent, colorMode, font, amoled]);
  // A change that turns light into dark or back (top-bar button, "Tema" in Settings) cross-fades the page (themeTransition.ts); every
  // other change applies at once. Read when a choice is applied, which is later than the press.
  const page = useRef({ dark });
  page.current = { dark };
  // A choice of theme is waiting for `themeSettle`. Until it is on the page and its fade has finished, another one is ignored.
  const pending = useRef(false);
  const changePreferences = useCallback((change: Partial<Preferences>, delay: number = themeSettle) => {
    const theme = change.theme;
    if (theme === undefined) { updatePreferences(change); return; }
    if (pending.current || themeFading(document)) return;
    const nextDark = theme === 'system' ? (androidBridge() ? phoneDark.current : null) ?? systemDark : theme === 'dark';
    const apply = () => { if (theme === 'system') setSystemDark(nextDark); updatePreferences(change); };
    pending.current = true;
    setTimeout(() => {
      pending.current = false;
      if (nextDark === page.current.dark && !themeFading(document)) apply();
      else switchTheme(document, () => flushSync(apply), { reducedMotion: reduceMotion, dark: nextDark });
    }, delay);
  }, [systemDark, reduceMotion, updatePreferences]);
  const setTipDismissed = useCallback((id: TipId, dismissed: boolean) => updatePreferences(({ dismissedTips }) => ({
    dismissedTips: [...dismissedTips.filter((other) => other !== id), ...(dismissed ? [id] : [])] })), [updatePreferences]);
  const toggleTheme = () => changePreferences({ theme: dark ? 'light' : 'dark' }, 0);
  // The device's theme differs from the one on the page. A change just reported is shown at once; right after a choice of
  // "Sistema" the report may still be on its way, so an old value waits before it is believed. The Android app asks for it only after the
  // fade (GlobalStyle), and a report of the previous choice can still arrive: there every value waits, from the end of the fade.
  const lastScheme = useRef(schemeDark);
  useEffect(() => {
    const reported = lastScheme.current !== schemeDark;
    lastScheme.current = schemeDark;
    if (preferences.theme !== 'system') { setSystemDark(schemeDark); return; }
    const believe = () => {
      phoneDark.current = schemeDark;
      if (schemeDark !== systemDark) switchTheme(document, () => flushSync(() => setSystemDark(schemeDark)), { reducedMotion: reduceMotion, dark: schemeDark });
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (!androidBridge()) timer = setTimeout(believe, reported ? 0 : 300);
    // Never confirmed yet and just reported: the answer to this choice, the page has not changed for it.
    const wait = phoneDark.current === null && reported ? 0 : nightModeDelay + 600;
    const cancel = androidBridge() ? afterReveal(document, () => { timer = setTimeout(believe, wait); }) : undefined;
    return () => { cancel?.(); clearTimeout(timer); };
  }, [schemeDark, systemDark, preferences.theme, reduceMotion]);
  // Without initial metrics the provider renders nothing until an effect has measured the safe area.
  const [safeArea] = useState(initialSafeAreaMetrics);
  return (
    <I18nProvider language={preferences.language}>
      <IconStyleProvider style={preferences.iconStyle}>
        <HapticsProvider enabled={preferences.haptics}>
        <TipsProvider show={preferences.showTips} dismissed={preferences.dismissedTips} setDismissed={setTipDismissed}>
        <FastScrollProvider value={!desktop && preferences.fastScrollbar}>
        <OrbsProvider value={backgroundAnimation}>
        <SafeAreaProvider initialMetrics={safeArea}>
          <PaperProvider theme={theme}>
            <GlobalStyle mode={preferences.theme} accent={accent} colorMode={colorMode} amoled={amoled} />
            <Root dark={dark} onToggleTheme={toggleTheme}
              preferences={preferences} onChangePreferences={(change) => changePreferences(change)} onResetPreferences={resetPreferences} />
            {/* Android app only: once a day, "Aggiornamento disponibile" when GitHub has a newer release (features/update). */}
            <AppUpdateCheck />
            <CacheCleanupNotice />
            <InviteNotice />
            <AppLockScreen />
          </PaperProvider>
        </SafeAreaProvider>
        </OrbsProvider>
        </FastScrollProvider>
        </TipsProvider>
        </HapticsProvider>
      </IconStyleProvider>
    </I18nProvider>
  );
}

function CacheCleanupNotice() {
  const { t } = useI18n();
  const [visible, setVisible] = useState(() => readCacheCleanupNotice());
  const dismiss = () => { writeCacheCleanupNotice(false); setVisible(false); };
  return <Portal><AppDialog variant="alert" visible={visible} onDismiss={dismiss}>
    <AppDialog.Title>{t("Copia offline ancora presente")}</AppDialog.Title>
    <AppDialog.Content><Text>{t(cacheCleanupMessage)}</Text></AppDialog.Content>
    <AppDialog.Actions><Button onPress={dismiss}>{t("Ho capito")}</Button></AppDialog.Actions>
  </AppDialog></Portal>;
}

type RootProps = {
  dark: boolean; onToggleTheme: () => void; preferences: Preferences;
  onChangePreferences: (change: Partial<Preferences>) => void; onResetPreferences: () => void;
};
// The mode decides which archive is opened; the two are never mixed. Each screen is mounted only in its own mode,
// so leaving a mode discards its listeners, drafts and views.
function Root(props: RootProps) {
  const { t } = useI18n();
  const { dark, onToggleTheme, preferences, onChangePreferences, onResetPreferences } = props;
  const [mode, setMode] = useState(startMode);
  // A mode inferred from an earlier Firebase session is saved, so that it no longer depends on staying signed in.
  useEffect(() => { if (startMode && !readStorageMode()) writeStorageMode(startMode); }, []);
  const changeMode = (next: StorageMode | null) => {
    // First choice of a mode: the welcome tour is still to be seen (preferences.ts, `tourAlreadySeen`).
    if (next && !preferences.tourSeen) onChangePreferences({ tourSeen: false });
    writeStorageMode(next); setMode(next);
  };
  const themeToggle = (
    <View {...themeControl}><IconButton size={24} style={styles.touch} icon={({ size, color }) => <ThemeIcon dark={dark} size={size} color={color} />}
      onPress={onToggleTheme} accessibilityLabel={dark ? t("Attiva tema chiaro") : t("Attiva tema scuro")} /></View>
  );
  const renderSettings = (onDone: () => void, archiveSections?: ReactNode, onResetArchive?: () => void, profile?: ProfileScope) => <SettingsPage preferences={preferences} dark={dark} onChange={onChangePreferences}
    onReset={onResetPreferences} onDone={onDone} archiveSections={archiveSections} onResetArchive={onResetArchive}
    profile={profile ?? (mode === 'standard' ? localProfile : undefined)} lockPin={mode === 'standard'} />;
  const shared = { ...props, themeToggle, renderSettings, onChangeMode: changeMode };
  if (mode === 'advanced') return <AdvancedEntry {...shared} />;
  if (mode === 'standard') return <StandardRoot {...shared} />;
  return <ChoiceRoot {...shared} />;
}

function AdvancedEntry(props: ModeProps) {
  const { t } = useI18n();
  const { themeToggle, onChangeMode, preferences } = props;
  const [Advanced, setAdvanced] = useState<ComponentType<ModeProps> | undefined>(() => loadedAdvanced);
  const [failed, setFailed] = useState(false);
  const [returning] = useState(() => readSessionHint() !== null);

  useEffect(() => {
    let active = true;
    loadAdvanced().then(({ default: loaded }) => {
      if (active) setAdvanced(() => loaded);
    }, () => { if (active) setFailed(true); });
    return () => { active = false; };
  }, []);

  if (Advanced) return <Advanced {...props} />;
  if (returning && !failed) {
    return <StartupCover visible start={startSection(preferences)} lists={preferences.listsEnabled} funds={preferences.fundsEnabled} topActions={themeToggle} />;
  }
  return <AppShell actions={themeToggle} brand={{ label: t("accesso"), onPress: leaveGuide }}>
    {failed ? <Card title={t("Avanzata non disponibile")}>
      <Text variant="bodyMedium" accessibilityRole="alert">{t("Impossibile caricare Avanzata. Controlla la connessione e ricarica la pagina.")}</Text>
      <View style={styles.loadActions}>
        <Button mode="contained" onPress={() => window.location.reload()}>{t("Ricarica")}</Button>
        <Button mode="outlined" onPress={() => onChangeMode(null)}>{t("Scegli un’altra modalità")}</Button>
      </View>
    </Card> : <View style={styles.center}><Spinner label={t("Caricamento della sessione")} /></View>}
  </AppShell>;
}

// First visit: no archive is opened and nothing is contacted until a mode is chosen.
function ChoiceRoot({ themeToggle, renderSettings, onChangeMode }: ModeProps) {
  const { t } = useI18n();
  const [settingsOpen, setSettingsOpen] = useState(false);
  useBackLayer(settingsOpen, backLevels.page, () => setSettingsOpen(false));
  return (
    <AppShell actions={<>{themeToggle}<SettingsButton onPress={() => setSettingsOpen(true)} /></>} brand={{ label: t("inizio"), onPress: () => goHome(() => setSettingsOpen(false)) }}>
      {settingsOpen ? renderSettings(() => setSettingsOpen(false)) : <ModeChoice onChoose={onChangeMode} />}
    </AppShell>
  );
}

// "Standard": the archive in IndexedDB on this device. No account, no sign-in, no Firebase.
function StandardRoot(props: ModeProps) {
  const { t } = useI18n();
  const { themeToggle, renderSettings, onChangeMode, preferences } = props;
  const [opened, setOpened] = useState<{ store: LocalStore } | { error: string } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  useBackLayer(settingsOpen, backLevels.page, () => setSettingsOpen(false));
  useEffect(() => {
    let cancelled = false;
    let store: LocalStore | undefined;
    openLocalDatabase().then((db) => {
      store = createLocalStore(db);
      if (cancelled) { store.close(); return; }
      setOpened({ store });
    }, (reason: unknown) => { if (!cancelled) setOpened({ error: reason instanceof Error ? reason.message : 'Archivio locale non disponibile in questo browser. Controlla che la navigazione privata o il blocco dei dati dei siti non siano attivi.' }); });
    return () => { cancelled = true; store?.close(); };
  }, []);
  if (opened && 'store' in opened) return <StandardWorkspace {...props} store={opened.store} />;
  if (!opened) return <View style={styles.fill} aria-hidden><div inert style={fillDiv}><StartupWorkspace start={startSection(preferences)} lists={preferences.listsEnabled} funds={preferences.fundsEnabled} topActions={themeToggle} /></div></View>;
  // The device cannot keep data (private browsing, storage blocked): say so; the other mode stays reachable.
  return (
    <AppShell actions={<>{themeToggle}<SettingsButton onPress={() => setSettingsOpen(true)} /></>} brand={{ label: t("inizio"), onPress: () => setSettingsOpen(false) }}>
      {settingsOpen ? renderSettings(() => setSettingsOpen(false)) : (
        <Card title={t("Dati non disponibili su questo dispositivo")}>
          <Text variant="bodyMedium" accessibilityRole="alert">{t(opened.error)}</Text>
          <View style={styles.start}><Button mode="outlined" onPress={() => onChangeMode(null)}>{t("Scegli un’altra modalità")}</Button></View>
        </Card>
      )}
    </AppShell>
  );
}

function StandardWorkspace({ store, themeToggle, renderSettings, onChangeMode, preferences, onChangePreferences }: ModeProps & { store: LocalStore }) {
  const { t } = useI18n();
  // Asks the browser to keep the device archive (automatic, no setting); the state is shown in Settings.
  const protection = useStorageProtection(store);
  // Reset from another tab: this one starts again too, before it writes its old preferences back.
  useEffect(() => store.onErased(() => window.location.reload()), [store]);
  const [settingsRequest, setSettingsRequest] = useState(0);
  const [notificationsRequest, setNotificationsRequest] = useState(0);
  const [categoriesRequest, setCategoriesRequest] = useState(0);
  const [tripsRequest, setTripsRequest] = useState(0);
  const [receiptsRequest, setReceiptsRequest] = useState(0);
  const [backupRequest, setBackupRequest] = useState(0);
  const [merchantsRequest, setMerchantsRequest] = useState(0);
  const [infoRequest, setInfoRequest] = useState(0);
  const [released, setReleased] = useState(false);
  const openBackup = () => setBackupRequest((n) => n + 1);
  const menu = <AccountMenu userName={preferences.userName} photoURL={null} avatar={(size) => <StandardAvatar size={size} />} onOpenSettings={() => setSettingsRequest((n) => n + 1)}
    onOpenNotifications={() => setNotificationsRequest((n) => n + 1)} onOpenCategories={() => setCategoriesRequest((n) => n + 1)} onOpenTrips={() => setTripsRequest((n) => n + 1)} onOpenReceipts={() => setReceiptsRequest((n) => n + 1)} onOpenBackup={openBackup}
    onOpenMerchants={() => setMerchantsRequest((n) => n + 1)} onOpenInfo={() => setInfoRequest((n) => n + 1)} />;
  return (
    <>
      <View style={styles.fill}>
        <DataWorkspace backend={store} scope="local" storageNote={t('Spese e categorie salvate su questo dispositivo.')}
          onReleased={() => setReleased(true)} categoriesRequest={categoriesRequest} tripsRequest={tripsRequest} receiptsRequest={receiptsRequest} backupRequest={backupRequest} merchantsRequest={merchantsRequest} infoRequest={infoRequest} settingsRequest={settingsRequest}
          notificationsRequest={notificationsRequest} localArchive={store}
          renderSettings={renderSettings}
          storage={<StandardStorage protection={protection} onChangeMode={onChangeMode} />}
          dashboardPreferences={preferences} onChangeDashboardPreferences={onChangePreferences}
          topActions={<>{themeToggle}{menu}</>} />
      </View>
      <StartupCover visible={!released} start={startSection(preferences)} lists={preferences.listsEnabled} funds={preferences.fundsEnabled} topActions={themeToggle} />
    </>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  touch: { margin: 0, width: 48, height: 48 },
  loadActions: { gap: spacing.sm, alignItems: 'flex-start' },
  center: { alignItems: 'center', padding: spacing.xxl },
  start: { alignSelf: 'flex-start' },
});
