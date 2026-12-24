import { useI18n } from '../i18n/I18nProvider';
import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { spacing } from '../theme/tokens';
import { ListGroup } from './ActionList';
import { TopPanel, type MenuAnchor } from './Overlay';
import { StateLayerPressable } from './StateLayerPressable';
import { SvgIcon, iconShapes } from './SvgIcon';

// Without `signedIn` there is no account (Standard mode, data on this device): the menu keeps only its pages. "Esci" is not in
// the menu any more (27 November, on request): it is in "Archiviazione e backup", Advanced mode.
// `avatar`: the picture chosen in Settings at a given size, drawn instead of the person glyph and the Google photo; with it the menu says
// nothing about the Google photo (loading, missing, "Riprova foto"). `ring`: the colour of a ring around the picture, the
// mark of the Advanced mode (22 November; never in the Standard mode; colour chosen in Settings, the main one by default).
type Props = { name?: string | null; email: string | null; photoURL: string | null; avatar?: (size: number) => ReactNode; ring?: string; signedIn?: boolean; onOpenSettings: () => void; onOpenNotifications: () => void; onOpenCategories: () => void; onOpenTemplates: () => void; onOpenReceipts: () => void; onOpenBackup: () => void; onOpenMerchants: () => void; onOpenInfo: () => void };

const buttonPicture = 36;
const panelPicture = 64;

// Account avatar → panel with who is signed in and the pages of the app that are not in the navigation (TopPanel: from the top edge
// on phones, under the avatar on wider windows; 24 December, on request, in place of the small anchored menu).
export function AccountMenu({ name, email, photoURL, avatar, ring, signedIn = false, onOpenSettings, onOpenNotifications, onOpenCategories, onOpenTemplates, onOpenReceipts, onOpenBackup, onOpenMerchants, onOpenInfo }: Props) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const [photoLoaded, setPhotoLoaded] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);
  const [photoAttempt, setPhotoAttempt] = useState(0);
  const [anchor, setAnchor] = useState<MenuAnchor>({ x: 0, y: 0, width: 0, height: 0 });
  const trigger = useRef<ComponentRef<typeof View>>(null);
  const openMenu = () => trigger.current?.measureInWindow((x, y, width, height) => { setAnchor({ x, y, width, height }); setOpen(true); });
  const picture = (size: number) => avatar?.(size) ?? <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2, backgroundColor: colors.primaryContainer }]}>
    <SvgIcon shape={iconShapes.user} size={Math.round(size * 0.61)} color={colors.onPrimaryContainer} />
    {photoURL && !photoFailed && <img key={photoAttempt} src={photoURL} alt="" aria-hidden draggable={false}
      width={size} height={size} referrerPolicy="no-referrer"
      onLoad={() => setPhotoLoaded(true)} onError={() => setPhotoFailed(true)}
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: photoLoaded ? 1 : 0, transition: 'opacity 200ms cubic-bezier(0.2, 0, 0, 1)' }} />}
  </View>;
  const row = (icon: string, title: string, onPress: () => void) => (
    <StateLayerPressable key={title} layerColor={colors.onSurface} role="button" accessibilityLabel={title} onPress={onPress} style={styles.row}>
      <SvgIcon shape={icon} size={24} color={colors.onSurface} />
      <Text variant="titleMedium" numberOfLines={1} style={styles.rowTitle}>{title}</Text>
    </StateLayerPressable>
  );
  const page = (icon: string, title: string, openPage: () => void) => row(icon, title, () => { setOpen(false); openPage(); });
  const title = signedIn ? name || email || t("Account senza e-mail") : t("Modalità Standard");
  const detail = signedIn ? (name ? email ?? t("Account senza e-mail") : null) : t("Dati su questo dispositivo");
  return (
    <>
      <View ref={trigger}>
        <StateLayerPressable layerColor={colors.onSurfaceVariant} radius={24} bleed={4} accessibilityRole="button"
          aria-haspopup="dialog" aria-expanded={open} accessibilityLabel={signedIn ? `Account${email ? `: ${email}` : ''}` : t("Menu")}
          onPress={openMenu} style={styles.trigger}>
          <View style={[styles.ring, { borderColor: ring ?? 'transparent' }]}>{picture(buttonPicture)}</View>
        </StateLayerPressable>
      </View>
      <TopPanel visible={open} onDismiss={() => setOpen(false)} anchor={anchor} label={signedIn ? 'Account' : t("Menu")}>
        <View style={styles.info}>
          <Text variant="labelMedium" style={[styles.kicker, { color: colors.primary }]}>{signedIn ? t("Account Google") : t("Menu")}</Text>
          <View style={styles.person}>
            {picture(panelPicture)}
            <View style={styles.names}>
              <Text variant={signedIn && !name ? 'titleMedium' : 'headlineSmall'} numberOfLines={1} selectable={signedIn}>{title}</Text>
              {detail !== null && <Text variant="bodyMedium" numberOfLines={1} selectable={signedIn} style={{ color: colors.onSurfaceVariant }}>{detail}</Text>}
              {signedIn && !avatar && (!photoURL || photoFailed || !photoLoaded) && <Text variant="bodySmall" accessibilityLiveRegion="polite" style={{ color: colors.onSurfaceVariant }}>
                {!photoURL ? t('Nessuna foto profilo disponibile per questo account.')
                  : photoFailed ? t('La foto profilo non si è caricata.') : t('Caricamento foto profilo…')}
              </Text>}
            </View>
          </View>
        </View>
        <ListGroup>
          {!avatar && photoURL && photoFailed && row(iconShapes.sync, t('Riprova foto'), () => { setPhotoLoaded(false); setPhotoFailed(false); setPhotoAttempt((attempt) => attempt + 1); })}
          {page(iconShapes.settings, t("Impostazioni"), onOpenSettings)}
          {page(iconShapes.bell, t("Notifiche"), onOpenNotifications)}
          {page(iconShapes.tag, t("Categorie"), onOpenCategories)}
          {page(iconShapes.template, t("Templates"), onOpenTemplates)}
          {/* The receipts read by the scan and its settings (26 November, on request; the settings were in Impostazioni). */}
          {page(iconShapes.receipt, t("Lista scansioni"), onOpenReceipts)}
          {page(iconShapes.database, t("Archiviazione e backup"), onOpenBackup)}
          {/* The merchants learned for the "Esercente" suggestions (22 November, on request). */}
          {page(iconShapes.store, t("Esercenti"), onOpenMerchants)}
          {/* Version, guide, creator and GitHub links: the last page of the menu (26 November, on request). */}
          {page(iconShapes.info, t("Info"), onOpenInfo)}
        </ListGroup>
      </TopPanel>
    </>
  );
}

const styles = StyleSheet.create({
  trigger: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  // Always 2 of border and 2 of gap around the 36 dp picture, transparent without the ring: turning it on never moves the picture.
  // Centred, not padded: at a fractional display scale (125%) the browser rounds the border down, and a padded picture sat towards
  // the top left (24 December, on request).
  ring: { width: 44, height: 44, borderRadius: 22, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  avatar: { overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  info: { gap: spacing.md },
  kicker: { textTransform: 'uppercase', letterSpacing: 2 },
  person: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  names: { flex: 1, minWidth: 0, gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, minHeight: 56, paddingVertical: spacing.sm, paddingHorizontal: 18 },
  rowTitle: { flex: 1, minWidth: 0 },
});
