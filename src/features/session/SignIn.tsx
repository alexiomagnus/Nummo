import { useScrollToTopOn } from '../../components/AppShell';
import { useI18n } from '../../i18n/I18nProvider';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { HelperText, Text, useTheme } from 'react-native-paper';
import { Button } from '../../components/Button';
import { isGuard } from '../../theme/backStack';
import { spacing } from '../../theme/tokens';
import { Guide } from './Guide';
import { LegalDocument, type LegalKind } from '../legal/LegalDocument';

// `onChangeMode`: back to the choice between the device archive and Firebase.
// `firebase`: the project connected from this browser (null: the demo's built-in one) and the way to change it.
type Props = { error: string | null; onSignIn: () => void; onChangeMode?: () => void;
  firebase?: { connected: string | null; onOpen: () => void }; firebaseNeedsUpdate?: boolean };

// The public pages live in the fragment (no router in the app): the guide at `#guida`, the terms at `#termini` and the
// privacy notice at `#privacy`. A direct link and a reload keep working, and the browser's Back button returns to the
// first screen. Hosting needs no rewrite for a fragment.
export type PublicPage = 'guide' | LegalKind;
const pageHashes: Readonly<Record<PublicPage, string>> = { guide: '#guida', terms: '#termini', privacy: '#privacy' };
const readPage = (): PublicPage | null => {
  if (typeof window === 'undefined') return null;
  const hash = window.location.hash;
  return (Object.keys(pageHashes) as PublicPage[]).find((page) => pageHashes[page] === hash) ?? null;
};

// Opened from a first screen: go back in history. Opened by a direct link: just clear the fragment.
// Also usable outside this component, hence the synthetic popstate. The entry's state is kept:
// it may be the guard of `theme/backStack.ts` (Settings opened over the guide).
export function leaveGuide() {
  if ((window.history.state as { guide?: boolean } | null)?.guide) window.history.back();
  else if (readPage()) { window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search); window.dispatchEvent(new PopStateEvent('popstate')); }
}

// The brand on a screen before the access: `closeLayers` closes Settings or the Firebase steps, then a public page still open
// below them is left as well. Its entry is under the guard of the back stack, which goes away on its own just after.
export function goHome(closeLayers: () => void) {
  closeLayers();
  if (!readPage()) return;
  if (!isGuard(window.history.state)) { leaveGuide(); return; }
  const leave = () => {
    if (isGuard(window.history.state)) return;
    window.removeEventListener('popstate', leave);
    setTimeout(leaveGuide, 0);
  };
  window.addEventListener('popstate', leave);
}

// The public pages as routes of the signed-out screens (mode choice and sign-in).
export function usePublicPage() {
  const [page, setPage] = useState(readPage);
  useEffect(() => {
    const sync = () => setPage(readPage());
    window.addEventListener('popstate', sync);
    window.addEventListener('hashchange', sync);
    return () => { window.removeEventListener('popstate', sync); window.removeEventListener('hashchange', sync); };
  }, []);
  const openPage = (next: PublicPage) => { window.history.pushState({ guide: true }, '', pageHashes[next]); setPage(next); };
  return { page, openPage, closePage: leaveGuide };
}

// The page shown in place of a first screen, or null.
export function PublicPageView({ page, onBack }: { page: PublicPage | null; onBack: () => void }) {
  if (page === 'guide') return <Guide onBack={onBack} />;
  if (page) return <LegalDocument kind={page} onBack={onBack} />;
  return null;
}

export function SignIn({ error, onSignIn, onChangeMode, firebase, firebaseNeedsUpdate }: Props) {
  const { t } = useI18n();
  const { colors } = useTheme();
  // No links to the public pages here (they stay on the mode choice); a direct `#guida`, `#termini` or `#privacy` link still opens them.
  const { page, closePage } = usePublicPage();
  useScrollToTopOn(page);
  if (page) return <PublicPageView page={page} onBack={closePage} />;
  return (
    <View style={styles.wrap}>
      <View style={styles.intro}>
        <Text variant="displaySmall" accessibilityRole="header" aria-level={1}>{t("Semplifica le tue spese.")}</Text>
        <Text variant="bodyLarge" style={{ color: colors.onSurfaceVariant }}>{t("Fallo in maniera pragmatica.")}</Text>
      </View>
      {/* One group: the two choices share width, height and spacing (primary filled, secondary outlined). */}
      <View style={styles.actions}>
        {error && <HelperText type="error" accessibilityRole="alert" style={styles.helper}>{t(error)}</HelperText>}
        <Button mode="contained" onPress={onSignIn} contentStyle={styles.button}>{t("Accedi con Google")}</Button>
        {onChangeMode && <Button mode="outlined" onPress={onChangeMode} contentStyle={styles.button}>{t("Usa Nummo senza account")}</Button>}
      </View>
      {firebase && <View style={styles.firebase}>
        {firebase.connected && <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>
          {t("Progetto Firebase collegato: {p0}", { p0: firebase.connected })}</Text>}
        <Button mode="text" compact onPress={firebase.onOpen}>{firebase.connected ? t("Cambia progetto Firebase") : t("Usa il tuo progetto Firebase")}</Button>
      </View>}
      {firebaseNeedsUpdate && <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{t("Aggiorna l’app Android per collegare il tuo progetto Firebase.")}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', maxWidth: 480, alignSelf: 'center', gap: spacing.xl, paddingTop: spacing.xl },
  intro: { gap: spacing.xs },
  helper: { paddingHorizontal: 0 },
  button: { minHeight: 48 },
  actions: { alignItems: 'stretch', gap: spacing.md },
  firebase: { alignItems: 'center', gap: spacing.xs },
});
