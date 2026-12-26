import { useI18n } from '../i18n/I18nProvider';
import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { glassSurface } from '../theme/theme';
import { groupGap, radius, spacing } from '../theme/tokens';
import { useSizeClass } from '../theme/useSizeClass';
import { Button } from './Button';
import { TopPanel } from './Overlay';
import { StateLayerPressable } from './StateLayerPressable';
import { SvgIcon, iconShapes } from './SvgIcon';
import { tourMark } from './tourMark';

// The panel reads the same in both modes (25 December, on request): "Menu", the name chosen in Settings ("Utente" without one), the mode and
// where the data are, without the address of the account.
// Without `signedIn` there is no account (Standard mode, data on this device): the menu keeps only its pages. "Esci" is not in
// the menu any more (27 November, on request): it is in "Archiviazione e backup", Advanced mode.
// `avatar`: the picture chosen in Settings at a given size, drawn instead of the person glyph and the Google photo; with it the menu says
// nothing about the Google photo (loading, missing, "Riprova foto"). `ring`: the colour of a ring around the picture, the
// mark of the Advanced mode (22 November; never in the Standard mode; colour chosen in Settings, the main one by default).
type Props = { userName: string; photoURL: string | null; avatar?: (size: number) => ReactNode; ring?: string; signedIn?: boolean; onOpenSettings: () => void; onOpenNotifications: () => void; onOpenCategories: () => void; onOpenTemplates: () => void; onOpenReceipts: () => void; onOpenBackup: () => void; onOpenMerchants: () => void; onOpenInfo: () => void };

const buttonPicture = 36;
const panelPicture = 64;

// Account avatar → panel from the top edge with who is signed in and the pages of the app that are not in the navigation (TopPanel;
// 24 December, on request, in place of the small anchored menu). The pages are one column on phones, two from medium and four
// from expanded, where the panel is as wide as the window.
export function AccountMenu({ userName, photoURL, avatar, ring, signedIn = false, onOpenSettings, onOpenNotifications, onOpenCategories, onOpenTemplates, onOpenReceipts, onOpenBackup, onOpenMerchants, onOpenInfo }: Props) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const [photoLoaded, setPhotoLoaded] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);
  const [photoAttempt, setPhotoAttempt] = useState(0);
  const size = useSizeClass();
  const columns = size === 'compact' ? 1 : size === 'medium' ? 2 : 4;
  const picture = (size: number) => avatar?.(size) ?? <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2, backgroundColor: colors.primaryContainer }]}>
    <SvgIcon shape={iconShapes.user} size={Math.round(size * 0.61)} color={colors.onPrimaryContainer} />
    {photoURL && !photoFailed && <img key={photoAttempt} src={photoURL} alt="" aria-hidden draggable={false}
      width={size} height={size} referrerPolicy="no-referrer"
      onLoad={() => setPhotoLoaded(true)} onError={() => setPhotoFailed(true)}
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: photoLoaded ? 1 : 0, transition: 'opacity 200ms cubic-bezier(0.2, 0, 0, 1)' }} />}
  </View>;
  const pages: readonly (readonly [icon: string, title: string, open: () => void])[] = [
    [iconShapes.settings, t("Impostazioni"), onOpenSettings],
    [iconShapes.bell, t("Notifiche"), onOpenNotifications],
    [iconShapes.tag, t("Categorie"), onOpenCategories],
    [iconShapes.template, t("Templates"), onOpenTemplates],
    // The receipts read by the scan and its settings (26 November, on request; the settings were in Impostazioni).
    [iconShapes.receipt, t("Lista scansioni & AI"), onOpenReceipts],
    [iconShapes.database, t("Archiviazione e backup"), onOpenBackup],
    // The merchants learned for the "Esercente" suggestions (22 November, on request).
    [iconShapes.store, t("Esercenti"), onOpenMerchants],
    // Version, guide, creator and GitHub links: the last page of the menu (26 November, on request).
    [iconShapes.info, t("Info"), onOpenInfo],
  ];
  const rows = Array.from({ length: pages.length / columns }, (_, index) => pages.slice(index * columns, (index + 1) * columns));
  // One group whatever the columns: only its four outer corners are large.
  const corner = (outer: boolean) => outer ? radius.group : radius.groupInner;
  const place = !signedIn ? t("Dati salvati su questo dispositivo") : t("Dati salvati in cloud");
  return (
    <>
      <View {...tourMark('menu')}>
        <StateLayerPressable layerColor={colors.onSurfaceVariant} radius={24} bleed={4} accessibilityRole="button"
          aria-haspopup="dialog" aria-expanded={open} accessibilityLabel={t("Menu")}
          onPress={() => setOpen(true)} style={styles.trigger}>
          <View style={[styles.ring, { borderColor: ring ?? 'transparent' }]}>{picture(buttonPicture)}</View>
        </StateLayerPressable>
      </View>
      <TopPanel visible={open} onDismiss={() => setOpen(false)} label={t("Menu")}>
        <View style={styles.info}>
          <Text variant="labelMedium" style={[styles.kicker, { color: colors.primary }]}>{t("Menu")}</Text>
          <View style={styles.person}>
            {ring ? <View style={[styles.panelRing, { borderColor: ring }]}>{picture(panelPicture)}</View> : picture(panelPicture)}
            <View style={styles.names}>
              <Text variant="headlineSmall" numberOfLines={1}>{userName.trim() || t("Utente")}</Text>
              <Text variant="titleSmall">{signedIn ? t("Modalità Avanzata") : t("Modalità Standard")}</Text>
              <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{place}</Text>
              {signedIn && !avatar && (!photoURL || photoFailed || !photoLoaded) && <Text variant="bodySmall" accessibilityLiveRegion="polite" style={{ color: colors.onSurfaceVariant }}>
                {!photoURL ? t('Nessuna foto profilo disponibile per questo account.')
                  : photoFailed ? t('La foto profilo non si è caricata.') : t('Caricamento foto profilo…')}
              </Text>}
            </View>
          </View>
          {!avatar && photoURL && photoFailed && <Button mode="outlined" icon={({ size: side, color }) => <SvgIcon shape={iconShapes.sync} size={side} color={color} />}
            style={styles.retry} onPress={() => { setPhotoLoaded(false); setPhotoFailed(false); setPhotoAttempt((attempt) => attempt + 1); }}>{t('Riprova foto')}</Button>}
        </View>
        <View style={styles.grid}>
          {rows.map((row, y) => <View key={y} style={styles.line}>
            {row.map(([icon, name, openPage], x) => {
              const [top, bottom, left, right] = [y === 0, y === rows.length - 1, x === 0, x === columns - 1];
              return <StateLayerPressable key={name} layerColor={colors.onSurface} role="button" accessibilityLabel={name}
                onPress={() => { setOpen(false); openPage(); }}
                style={[styles.row, columns > 1 && styles.rowWide, glassSurface(colors), { borderTopLeftRadius: corner(top && left), borderTopRightRadius: corner(top && right),
                  borderBottomLeftRadius: corner(bottom && left), borderBottomRightRadius: corner(bottom && right) }]}>
                <SvgIcon shape={icon} size={24} color={colors.onSurface} />
                <Text variant="titleMedium" numberOfLines={1} style={styles.rowTitle}>{name}</Text>
              </StateLayerPressable>;
            })}
          </View>)}
        </View>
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
  // The same mark around the larger picture of the panel (25 December, on request), as in the preview of Settings.
  panelRing: { width: panelPicture + 12, height: panelPicture + 12, borderRadius: panelPicture / 2 + 6, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
  avatar: { overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  info: { gap: spacing.md },
  kicker: { textTransform: 'uppercase', letterSpacing: 2 },
  person: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  names: { flex: 1, minWidth: 0, gap: 2 },
  retry: { alignSelf: 'flex-start' },
  grid: { gap: groupGap },
  line: { flexDirection: 'row', gap: groupGap },
  row: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.lg, minHeight: 56, paddingVertical: spacing.sm, paddingHorizontal: 18 },
  rowWide: { minHeight: 72 },
  rowTitle: { flex: 1, minWidth: 0 },
});
