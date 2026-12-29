import { useEffect, useMemo, useState, type ComponentProps, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { AccountMenu } from '../../components/AccountMenu';
import { AppShell, useScrollToTopOn } from '../../components/AppShell';
import { useBackLayer } from '../../components/BackNavigation';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Spinner } from '../../components/Spinner';
import { useI18n } from '../../i18n/I18nProvider';
import { androidGoogleClientId, inAndroidApp } from '../../services/androidApp';
import {
  activeFirebaseConfig, backendMode, builtInFirebaseConfig, customFirebaseConfig, customFirebaseTarget,
  firestoreEmulator, missingFirebaseConfig, persistentCache,
} from '../../services/backendConfig';
import { getDatabase, warmUpServices } from '../../services/firebase';
import { createFirestoreStore } from '../../services/firestoreStore';
import { checkOwnerAccess, type OwnerAccess } from '../../services/ownerAccess';
import { readSessionHint, writeSessionHint } from '../../services/sessionHint';
import { backLevels } from '../../theme/backStack';
import { accentSwatchColor } from '../../theme/theme';
import { radius, spacing } from '../../theme/tokens';
import { useLockRecovery } from '../lock/AppLock';
import { disableAppLock } from '../lock/appLockStore';
import { AccessDenied } from '../session/AccessDenied';
import { FirebaseConnect, OwnerSetup } from '../session/FirebaseSetup';
import { switchFirebase } from '../session/firebaseConnection';
import { PublicPageView, SignIn, goHome, usePublicPage } from '../session/SignIn';
import { useSession } from '../session/useSession';
import { ProfileAvatar } from '../settings/ProfileImageCard';
import { useProfileImage } from '../settings/useProfileImage';
import { useProfileSync } from '../settings/useProfileSync';
import { DataWorkspace, startSection, type StorageSlot } from '../workspace/Workspace';
import { SettingsButton, StartupCover, type ModeProps } from './ModeChrome';
import { ModeTransfer } from './ModeTransfer';
import { AdvancedStorage } from './StorageSection';

const demo = backendMode === 'emulator';
const configMissing = missingFirebaseConfig.length > 0;
// A cloud build has no project of its own: Advanced starts from "Collega il tuo Firebase".
const projectMissing = !configMissing && activeFirebaseConfig === null;
const ready = !configMissing && !projectMissing;
if (ready) warmUpServices();

type WorkspaceProps = Omit<ComponentProps<typeof DataWorkspace>, 'backend' | 'scope'>;
function AdvancedWorkspace({ uid, ...props }: WorkspaceProps & { uid: string }) {
  const backend = useMemo(() => createFirestoreStore(getDatabase(), uid), [uid]);
  return <DataWorkspace backend={backend} scope={uid} {...props} />;
}

// Advanced without a connected project: the connection steps, or the update notice in an app that cannot connect one.
// The public pages opened by a direct link stay reachable, as on the sign-in screen.
function ConnectFirst({ target, onLeave }: { target: ComponentProps<typeof FirebaseConnect>['target'] | null; onLeave: () => void }) {
  const { t } = useI18n();
  const { page, closePage } = usePublicPage();
  useScrollToTopOn(page);
  if (page) return <PublicPageView page={page} onBack={closePage} />;
  if (target) return <FirebaseConnect target={target} connected={null} site={null} signedIn={false} onCancel={onLeave} />;
  return (
    <Card title={t("Collega il tuo Firebase")}>
      <Text variant="bodyMedium">{t("Aggiorna l’app Android per collegare il tuo progetto Firebase.")}</Text>
      <View style={styles.start}><Button mode="outlined" style={styles.pill} onPress={onLeave}>{t("Scegli un’altra modalità")}</Button></View>
    </Card>
  );
}

// "Avanzata": the user's own Firebase project (BYOF), Google sign-in, Firestore. Unchanged flow.
export default function AdvancedRoot({ themeToggle, renderSettings, onChangeMode, preferences, onChangePreferences }: ModeProps) {
  const { t } = useI18n();
  const theme = useTheme();
  // Signed out, Settings replaces the sign-in screen until "Fatto".
  const [settingsOpen, setSettingsOpen] = useState(false);
  // "Collega il tuo Firebase" replaces the sign-in screen (or the private-Nummo screen) until "Annulla".
  const [connectOpen, setConnectOpen] = useState(false);
  const [nativeClient] = useState(androidGoogleClientId);
  const connectTarget = !inAndroidApp() || (customFirebaseTarget === 'cloud' && nativeClient) ? customFirebaseTarget : null;
  // Back closes them as "Fatto" and "Annulla" do (Settings first when both are open: it was opened last).
  useBackLayer(settingsOpen, backLevels.page, () => setSettingsOpen(false));
  useBackLayer(connectOpen, backLevels.page, () => setConnectOpen(false));
  // Account menu pages (Settings, Notifications, Categories, import/export): each request (a counter) opens its page in the workspace.
  const [settingsRequest, setSettingsRequest] = useState(0);
  const [notificationsRequest, setNotificationsRequest] = useState(0);
  const [categoriesRequest, setCategoriesRequest] = useState(0);
  const [tripsRequest, setTripsRequest] = useState(0);
  const [receiptsRequest, setReceiptsRequest] = useState(0);
  const [backupRequest, setBackupRequest] = useState(0);
  const [merchantsRequest, setMerchantsRequest] = useState(0);
  const [infoRequest, setInfoRequest] = useState(0);
  const session = useSession(ready);
  // "Esci" goes back to the first screen (Standard / Avanzata), not to the sign-in screen (user's request, 21 November).
  const signOut = () => { if (session.status === 'signed-in') session.signOut(() => onChangeMode(null)); };
  // App lock, signed in: "Non riesco a sbloccare" signs out (the data need Google again) and turns the lock off afterwards.
  useLockRecovery(session.status === 'signed-in' ? () => session.signOut(() => { disableAppLock(); onChangeMode(null); }) : null);
  const storageNote = t(demo || firestoreEmulator
    ? 'Spese e categorie negli emulatori locali Firestore.'
    : 'Spese e categorie nel tuo progetto Firebase personale.') + ' ' + t(persistentCache
      ? 'Cache offline SDK abilitata dove supportata: usa un dispositivo fidato.'
      : 'Cache in memoria: le scritture offline non sopravvivono alla chiusura.');
  const openBackup = () => setBackupRequest((n) => n + 1);
  // The storage section of the backup page: the connected project and the offline cache.
  const storage = (): StorageSlot => ({ backend, enabled, shown, archive }) => <>
    <AdvancedStorage onChangeMode={onChangeMode}
      onSignOut={session.status === 'signed-in' ? signOut : undefined} signingOut={session.status === 'signed-in' && session.busy}
      project={configMissing ? '' : activeFirebaseConfig?.projectId ?? ''} cache={persistentCache}
      connected={customFirebaseConfig !== null} onDisconnect={() => switchFirebase(null, true)} />
    <ModeTransfer backend={backend} enabled={enabled} shown={shown} archive={archive} />
  </>;
  useProfileSync(session.status === 'signed-in' ? session.user.uid : null, preferences.userName, (userName) => onChangePreferences({ userName }));
  // The picture chosen for this account in Settings (since 22 November); nothing chosen: the Google photo, as before.
  const chosenAvatar = useProfileImage(session.status === 'signed-in' ? session.user.uid : 'local');
  // The ring marks the Advanced mode, always in the app's colour (the choice of another one went on 27 November, on request).
  const ringColor = accentSwatchColor(theme.colors);
  const advancedSettings = (onDone: () => void, archiveSections?: ReactNode, onResetArchive?: () => void) =>
    renderSettings(onDone, archiveSections, onResetArchive, session.status === 'signed-in' ? { scope: session.user.uid, googlePhoto: session.user.photoURL } : undefined);
  const account = session.status === 'signed-in'
    ? <AccountMenu key={`${session.user.uid}:${session.user.photoURL ?? ''}`} userName={preferences.userName} photoURL={session.user.photoURL} ring={ringColor} signedIn
      avatar={chosenAvatar.kind === 'none' ? undefined : (size) => <ProfileAvatar image={chosenAvatar} size={size} />} onOpenSettings={() => setSettingsRequest((n) => n + 1)}
      onOpenNotifications={() => setNotificationsRequest((n) => n + 1)} onOpenCategories={() => setCategoriesRequest((n) => n + 1)} onOpenTrips={() => setTripsRequest((n) => n + 1)} onOpenReceipts={() => setReceiptsRequest((n) => n + 1)}
      onOpenBackup={openBackup} onOpenMerchants={() => setMerchantsRequest((n) => n + 1)} onOpenInfo={() => setInfoRequest((n) => n + 1)} /> : null;

  // Startup: while Auth restores the session and the first data load, the workspace shell shows loading status.
  // No duplicate form with fake empty data. Only when the previous visit
  // ended signed in; it grants nothing, the real screen still needs the session.
  const [hint] = useState(() => readSessionHint());
  const [releasedUid, setReleasedUid] = useState<string | null>(null);
  useEffect(() => {
    if (session.status === 'signed-in') { writeSessionHint(backendMode === 'cloud' ? 'cloud' : 'local'); setSettingsOpen(false); }
    // Without a project nobody can be signed in: a hint left by an earlier version is dropped.
    else if (session.status === 'signed-out' || projectMissing) writeSessionHint(null);
  }, [session.status]);
  const signedIn = session.status === 'signed-in';
  // A Google account that is not the owner gets a clear screen instead of a workspace full of "access denied".
  // Checked alongside the workspace (the owner's startup does not wait for it); only a refusal changes the screen.
  const uid = signedIn ? session.user.uid : null;
  const [access, setAccess] = useState<{ uid: string; value: OwnerAccess; attempt: number } | null>(null);
  // "Controlla di nuovo" (connected project, owner not set yet) repeats the check.
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (uid === null) return;
    let live = true;
    void checkOwnerAccess(getDatabase(), uid).then((value) => { if (live) setAccess({ uid, value, attempt }); });
    return () => { live = false; };
  }, [uid, attempt]);
  const denied = signedIn && access?.uid === session.user.uid && access.value === 'denied';
  const checking = denied && access.attempt !== attempt;
  const showStartup = (session.status === 'loading' && hint !== null) || (signedIn && !denied && releasedUid !== session.user.uid);

  // One fixed list of slots: the placeholder keeps its place from "loading" to "signed in".
  return (
    <>
      {signedIn && session.error && !denied ? (
        <View style={[styles.alert, { backgroundColor: theme.colors.errorContainer }]}>
          <Text accessibilityRole="alert" style={{ color: theme.colors.onErrorContainer }}>{t(session.error)}</Text>
        </View>
      ) : null}
      {denied ? (
        <AppShell actions={themeToggle} brand={{ label: t("accesso"), onPress: () => goHome(() => setConnectOpen(false)) }}>
          {connectOpen && connectTarget
            ? <FirebaseConnect target={connectTarget} connected={customFirebaseConfig} site={builtInFirebaseConfig} signedIn
              onCancel={() => setConnectOpen(false)} />
            // A project connected from this browser: the owner is still to be set (or the Rules to be published).
            : customFirebaseConfig
              ? <OwnerSetup project={customFirebaseConfig.projectId} uid={session.user.uid} email={session.user.email} busy={session.busy}
                error={session.error} checking={checking} onCheck={() => setAttempt((n) => n + 1)}
                onChangeProject={() => setConnectOpen(true)} onSignOut={signOut} />
              : <AccessDenied email={session.user.email} busy={session.busy} error={session.error}
                onSignOut={signOut} onUseStandard={() => session.signOut(() => onChangeMode('standard'))}
                onConnect={connectTarget ? () => setConnectOpen(true) : undefined} />}
        </AppShell>
      ) : null}
      {signedIn && !denied ? (
        <View style={styles.fill} pointerEvents={session.busy ? 'none' : 'auto'}>
          <AdvancedWorkspace key={session.user.uid} uid={session.user.uid} googlePhoto={session.user.photoURL} storageNote={storageNote}
            onReleased={() => setReleasedUid(session.user.uid)} categoriesRequest={categoriesRequest} tripsRequest={tripsRequest} receiptsRequest={receiptsRequest} backupRequest={backupRequest} merchantsRequest={merchantsRequest} infoRequest={infoRequest}
            settingsRequest={settingsRequest} notificationsRequest={notificationsRequest} renderSettings={advancedSettings}
            storage={storage()}
            dashboardPreferences={preferences} onChangeDashboardPreferences={onChangePreferences}
            topActions={<>{themeToggle}{account}</>} />
        </View>
      ) : null}
      <StartupCover visible={showStartup} start={startSection(preferences)} lists={preferences.listsEnabled} funds={preferences.fundsEnabled} topActions={themeToggle} />
      {!signedIn && !showStartup ? (
        <AppShell actions={<>{themeToggle}<SettingsButton onPress={() => setSettingsOpen(true)} /></>} brand={projectMissing
          // Nothing to sign in to yet: home is the choice of the mode.
          ? { label: t("inizio"), onPress: () => goHome(() => { setSettingsOpen(false); onChangeMode(null); }) }
          : { label: t("accesso"), onPress: () => goHome(() => { setSettingsOpen(false); setConnectOpen(false); }) }}>
          {projectMissing && !settingsOpen && <ConnectFirst target={connectTarget} onLeave={() => onChangeMode(null)} />}
          {configMissing && !settingsOpen && (
            <Card title={t("Configurazione Firebase mancante")}>
              <Text variant="bodyMedium">
                {t("Mancano: ")}{missingFirebaseConfig.join(', ')}{t(". Copia `.env.example` in `.env.local`, compila i valori e riavvia Expo.")}</Text>
              <View style={styles.start}><Button mode="outlined" style={styles.pill} onPress={() => onChangeMode(null)}>{t("Scegli un’altra modalità")}</Button></View>
            </Card>
          )}
          {settingsOpen && renderSettings(() => setSettingsOpen(false))}
          {!settingsOpen && connectOpen && connectTarget && <FirebaseConnect target={connectTarget} connected={customFirebaseConfig}
            site={builtInFirebaseConfig} signedIn={false} onCancel={() => setConnectOpen(false)} />}
          {!settingsOpen && !connectOpen && session.status === 'loading' && <View style={styles.center}><Spinner label={t("Caricamento della sessione")} /></View>}
          {!settingsOpen && !connectOpen && session.status === 'signed-out' && <SignIn error={session.error} onSignIn={session.signIn} onUseStandard={() => onChangeMode('standard')}
            firebase={connectTarget ? { connected: customFirebaseConfig?.projectId ?? null, onOpen: () => setConnectOpen(true) } : undefined}
            firebaseNeedsUpdate={inAndroidApp() && customFirebaseTarget === 'cloud' && !nativeClient} />}
        </AppShell>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { alignItems: 'center', padding: spacing.xxl },
  alert: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  start: { alignSelf: 'flex-start' },
  pill: { borderRadius: radius.pill },
});
