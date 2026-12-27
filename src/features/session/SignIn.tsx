import { useScrollToTopOn } from '../../components/AppShell';
import { useI18n } from '../../i18n/I18nProvider';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { Button } from '../../components/Button';
import { LinkTile } from '../../components/LinkTile';
import { iconShapes } from '../../components/SvgIcon';
import { isGuard } from '../../theme/backStack';
import { radius, spacing } from '../../theme/tokens';
import { useSizeClass } from '../../theme/useSizeClass';
import { Guide } from './Guide';
import { PublicFooter } from './PublicFooter';
import { LegalDocument, type LegalKind } from '../legal/LegalDocument';

// `onUseStandard`: opens the archive of the device (24 December, on request: it used to stop at the choice of the mode).
// `firebase`: the project connected from this browser (null: the demo's built-in one) and the way to change it.
type Props = { error: string | null; onSignIn: () => void; onUseStandard?: () => void;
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

export function SignIn({ error, onSignIn, onUseStandard, firebase, firebaseNeedsUpdate }: Props) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const { page, openPage, closePage } = usePublicPage();
  useScrollToTopOn(page);
  // Phones: tighter, as in ModeChoice, so that the whole page with the credit at its foot fits the Android app on a Pixel 8 (27 December, on report).
  const compact = useSizeClass() === 'compact';
  if (page) return <PublicPageView page={page} onBack={closePage} />;
  // The look of the mode choice (24 December, on request): the way in on the filled card, the other choices as tiles.
  return (
    <View style={[styles.wrap, compact && styles.wrapCompact]}>
      <View style={styles.intro}>
        <Text variant="displaySmall" accessibilityRole="header" aria-level={1}>{t("Semplifica le tue spese.")}</Text>
        <Text variant="bodyLarge" style={{ color: colors.onSurfaceVariant }}>{t("Accedi per aprire i tuoi dati.")}</Text>
      </View>
      <View role="group" aria-label={t("Avanzata")} style={[styles.card, compact && styles.cardCompact, { backgroundColor: colors.primaryContainer }]}>
        <View style={styles.heading}>
          <Text variant="titleLarge" accessibilityRole="header" aria-level={2} style={[styles.title, { color: colors.onPrimaryContainer }]}>{t("Avanzata")}</Text>
          <View style={[styles.badge, { backgroundColor: colors.primary }]}><Text variant="labelMedium" style={{ color: colors.onPrimary }}>Firebase</Text></View>
        </View>
        <Text variant="bodyLarge" style={{ color: colors.onPrimaryContainer }}>{t("Usa l’account Google proprietario del progetto. Ritrovi le tue spese su ogni dispositivo.")}</Text>
        {error && <View style={[styles.error, { backgroundColor: colors.errorContainer }]}>
          <Text variant="bodyMedium" accessibilityRole="alert" style={{ color: colors.onErrorContainer }}>{t(error)}</Text>
        </View>}
        <Button mode="contained" onPress={onSignIn} style={styles.action}>{t("Accedi con Google")}</Button>
      </View>
      <View style={styles.tiles}>
        {firebase && <LinkTile icon={iconShapes.cloud} title={firebase.connected ? t("Cambia progetto Firebase") : t("Usa il tuo progetto Firebase")}
          text={firebase.connected ? t("Collegato: {p0}", { p0: firebase.connected }) : t("Collega un progetto tuo")} end={iconShapes.chevronRight} onPress={firebase.onOpen} />}
        {onUseStandard && <LinkTile icon={iconShapes.swap} title={t("Usa Nummo senza account")} text={t("Apri la modalità Standard su questo dispositivo")}
          end={iconShapes.chevronRight} onPress={onUseStandard} />}
      </View>
      {firebaseNeedsUpdate && <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{t("Aggiorna l’app Android per collegare il tuo progetto Firebase.")}</Text>}
      <PublicFooter onOpen={openPage} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', maxWidth: 880, alignSelf: 'center', gap: spacing.xl, paddingTop: spacing.xl },
  wrapCompact: { gap: spacing.lg, paddingTop: spacing.sm },
  cardCompact: { padding: spacing.lg },
  intro: { gap: spacing.xs },
  card: { gap: spacing.md, padding: spacing.xl, borderRadius: radius.dialog },
  heading: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm },
  title: { fontWeight: '700' },
  badge: { paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: radius.pill },
  error: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderRadius: radius.control },
  action: { alignSelf: 'flex-start', borderRadius: radius.pill },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.lg },
});
