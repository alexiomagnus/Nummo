import { ListTotalModePicker } from '../lists/ListDialogs';
import { useState, type ReactNode } from 'react';
import { useI18n } from '../../i18n/I18nProvider';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { ConfirmButton, ResetButton } from '../../components/Button';
import { ActionRow, ListGroup, OptionRow, RowBody, RowDivider, ToggleRow } from '../../components/ActionList';
import { useSnackbar } from '../../components/SnackbarHost';
import { DoneButton } from '../../components/DoneButton';
import { CategoryGlyph } from '../../components/CategoryGlyph';
import { iconStyles, iconStyleText } from '../../components/categoryIconSets';
import type { CategoryIcon } from '../../domain/category';
import { ChoiceChips } from '../../components/ChoiceChips';
import { PageHeader } from '../../components/PageHeader';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { accentLabels, accentSwatches, accents, hasSystemColors, type ColorMode } from '../../theme/palette';
import { layout, radius, spacing } from '../../theme/tokens';
import { SegmentedButtons } from '../../components/SegmentedButtons';
import { startPages, type FontChoice, type Preferences, type StartPage } from './preferences';
import type { TimeFormat } from '../../domain/timeFormat';
import { deviceTimeZone } from '../../domain/pushSchedule';
import { autoTimeZone, timeZoneChoices } from '../../domain/timeZones';
import { MenuSelect } from '../../components/MenuSelect';
import { Disclosure } from '../../components/Disclosure';
import { ScaleSlider } from '../../components/ScaleSlider';
import { Logo } from '../../components/Logo';
import { PixelReceipt } from '../../components/PixelReceipt';
import { appIconColors, appIconLabels, appIcons, parseAppIcon, type AppIcon } from '../../domain/appIcons';
import { androidAppIcons, inAndroidApp } from '../../services/androidApp';
import { themeRow } from '../../theme/themeTransition';
import { ThemePicker } from './ThemePicker';
import { backgroundIntensity, backgroundLabels, backgrounds, type Background } from '../../theme/background';
import { hasHaptics } from '../../theme/haptics';
import { useSizeClass } from '../../theme/useSizeClass';
import { ProfileImageCard, type ProfileScope } from './ProfileImageCard';
import { AppLockCard } from '../lock/AppLock';
import { resetAppLockDelay } from '../lock/appLockStore';
import { noProfileImage } from './profileImage';
import { announceProfile } from './profileEdits';
import { saveProfileImage } from './useProfileImage';

// Read once: only in the Android app (23 November, on request), where the vibration is Android's touch feedback.
const vibrationAvailable = hasHaptics();
// The interface scale needs a browser that honours the viewport tag: touch devices, and the Android app from 0.3.14 (its WebView
// uses the wide viewport only from then on, which `appIcon` marks); a desktop browser has its own zoom. The icon only in the app.
const iconsAvailable = androidAppIcons() !== undefined;
const scaleAvailable = inAndroidApp() ? iconsAvailable : typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;
const vibrationNote = "Una breve vibrazione quando tocchi l'app o trascini la barra di scorrimento.";

type Props = {
  preferences: Preferences;
  dark: boolean;
  onChange: (change: Partial<Preferences>) => void;
  onReset: () => void;
  onDone: () => void;
  // Sections that need the open archive (preferred categories), given by the workspace; absent when signed out.
  archiveSections?: ReactNode;
  // Back to the defaults of what `archiveSections` shows (preferred categories and fund of the open archive).
  onResetArchive?: () => void;
  // The picture of the account button, first on the page: Standard (`local`), or Advanced signed in (the UID, with the
  // Google photo as the picture when nothing is chosen). Absent: no card (signed out, mode choice).
  profile?: ProfileScope;
  // Standard mode: the app lock asks for a PIN to turn it off from the lock screen.
  lockPin?: boolean;
};

// "Material You" only where the phone gives its palettes (Android app 0.3.11+), first and the default there (27 November).
// A function, not a constant: the palettes are read in App.tsx after the imports have run, so a module-level check was always false
// (the option never showed in the app 0.3.11–0.3.13).
const colorModeOptions = (): { value: ColorMode; label: string; shape: string }[] => [
  ...(hasSystemColors() ? [{ value: 'system' as const, label: 'Material You', shape: iconShapes.sparkles }] : []),
  { value: 'palette', label: 'Palette', shape: iconShapes.palette }, { value: 'mono', label: 'Monocolore', shape: iconShapes.contrast },
];
const fontOptions: { value: FontChoice; label: string }[] = [
  { value: 'google', label: 'Google Sans' }, { value: 'system', label: 'Sistema' },
];
const timeFormatOptions: { value: TimeFormat; label: string }[] = [
  { value: '12h', label: '12 ore (AM/PM)' }, { value: '24h', label: '24 ore' },
];
// Sample of four categories, drawn in each style whatever the chosen one is.
const iconPreview: CategoryIcon[] = ['cart', 'popcorn', 'shirt', 'train'];

// Display settings page, opened from the account menu (or the sign-in screen), outside the main destinations.
// Every change applies at once and is kept in this browser; nothing here touches expense data.
// Sections stack on phones (Lingua, Carattere, Formato dell'ora, Fuso orario, then Tema and Colore); when the page is wide enough, Lingua,
// Carattere, Formato dell'ora and Fuso orario form the left column and Tema and Colore the right one, and the wider sections follow at full width.
const backgroundIcons: Record<Background, string> = { circles: iconShapes.circle, rings: iconShapes.rings, space: iconShapes.sparkles,
  snow: iconShapes.snow, particles: iconShapes.particles, none: iconShapes.eyeOff };

// The pages the app can open on: the four destinations of the navigation and the "Nuova spesa" form (the default).
const startPageLabels: Record<StartPage, string> = { expense: 'Nuova spesa', list: 'Uscite', dashboard: 'Analisi', funds: 'Fondi', lists: 'Liste' };
const startPageIcons: Record<StartPage, string> = { expense: iconShapes.plus, list: iconShapes.list, dashboard: iconShapes.chart, funds: iconShapes.wallet, lists: iconShapes.checklist };

export function SettingsPage({ preferences, dark, onChange, onReset, onDone, archiveSections, onResetArchive, profile, lockPin = false }: Props) {
  // "Ripristina predefiniti" brings back the defaults of everything on this page (user's request, 21 November): the
  // preferences, the profile picture and, with an archive open, its preferred categories and fund. The receipt scan moved to
  // "Scansioni & AI" (26 November, on request) and is no longer reset from here.
  // The app lock is the exception: only its delay goes back to the default, since turning it off asks for the fingerprint.
  // Scale and app icon change the whole interface at once: the choice waits for "Applica" (or "Reimposta"), as in Morphe (28 November,
  // on request; first a confirm dialog the same day). Until then the slider shows the pending value and nothing is applied.
  const [scalePending, setScalePending] = useState<number | null>(null);
  // The background intensity and the icon style wait for "Applica" too (user's request, 29 November).
  const [intensityPending, setIntensityPending] = useState<number | null>(null);
  const [stylePending, setStylePending] = useState<typeof preferences.iconStyle | null>(null);
  const resetAll = () => { onReset(); resetAppLockDelay(); if (profile) { announceProfile({ scope: profile.scope, name: '' }); saveProfileImage(noProfileImage, profile.scope); } onResetArchive?.(); };
  const notify = useSnackbar();
  const restoreTips = () => {
    if (preferences.dismissedTips.length === 0) { notify("Nessun suggerimento da ripristinare", 'info'); return; }
    onChange({ dismissedTips: [] });
    notify("Suggerimenti ripristinati");
  };
  const { t } = useI18n();
  const { colors } = useTheme();
  const sizeClass = useSizeClass();
  const phone = sizeClass === 'compact';
  const desktop = sizeClass === 'expanded';
  const device = deviceTimeZone();
  const zones = timeZoneChoices([device, preferences.timeZone]);
  // A start page that is switched off opens Nuova spesa (startSection in Workspace): the row says so.
  const startPage = (preferences.startPage === 'lists' && !preferences.listsEnabled) || (preferences.startPage === 'funds' && !preferences.fundsEnabled) ? 'expense' : preferences.startPage;
  return (
    <View style={styles.root}>
      <PageHeader title={t("Impostazioni")} action={<DoneButton onPress={onDone} />} />
      {/* The grouped rows of "Scansioni & AI" and "Info" (user's request, 27 November), one column at every size: each setting is a
          row with a tonal tile and its choices under it. */}
      {profile && <ProfileImageCard scope={profile.scope} googlePhoto={profile.googlePhoto} name={preferences.userName} onName={(userName) => { onChange({ userName }); announceProfile({ scope: profile.scope, name: userName }); }} />}
      <ListGroup icon={iconShapes.globe} label={t("Lingua e ora")}>
        <OptionRow icon={iconShapes.globe} title={t("Lingua")}>
          <ChoiceChips label={t("Lingua")} options={[{ value: 'en', label: 'English' }, { value: 'it', label: 'Italiano' }]}
            value={preferences.language} onChange={(language) => language && onChange({ language })} />
        </OptionRow>
        <RowDivider />
        <OptionRow icon={iconShapes.clock} title={t("Formato dell’ora")}>
          <ChoiceChips label={t("Formato dell’ora")} options={timeFormatOptions.map((entry) => ({ ...entry, label: t(entry.label) }))}
            value={preferences.timeFormat} onChange={(value) => value && onChange({ timeFormat: value })} />
        </OptionRow>
        <RowDivider />
        <OptionRow icon={iconShapes.calendar} title={t("Fuso orario")}>
          <ChoiceChips label={t("Fuso orario")} value={preferences.timeZone === autoTimeZone ? 'auto' : 'custom'}
            options={[{ value: 'auto', label: t("Automatico") }, { value: 'custom', label: t("Scegli un fuso") }]}
            onChange={(value) => { if (value === 'auto') onChange({ timeZone: autoTimeZone }); else if (value) onChange({ timeZone: device }); }} />
          {preferences.timeZone === autoTimeZone
            ? <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{t("Fuso orario: {p0}", { p0: device.replace(/_/g, ' ') })}</Text>
            : <MenuSelect panel whole label={t("Fuso")} icon={iconShapes.calendar} value={preferences.timeZone} options={zones}
                onChange={(timeZone) => onChange({ timeZone })} />}
        </OptionRow>
      </ListGroup>
      {((scaleAvailable && !desktop) || iconsAvailable) && <ListGroup icon={iconShapes.smartphone} label={t("Visualizzazione")}>
        {scaleAvailable && !desktop && <><ScaleSlider value={scalePending ?? preferences.uiScale} onChange={(uiScale) => setScalePending(uiScale === preferences.uiScale ? null : uiScale)} />
          {/* The bar fades and slides in and out (28 November, on request): `Disclosure`, the same in-flow motion as the options under a switch. */}
          <Disclosure grow open={scalePending !== null}><RowBody><ApplyBar onReset={() => setScalePending(null)} onApply={() => { if (scalePending !== null) onChange({ uiScale: scalePending }); setScalePending(null); }} /></RowBody></Disclosure></>}
        {iconsAvailable && <OptionRow icon={iconShapes.smartphone} title={t("Icona dell'app")}>
          <AppIconChoice /></OptionRow>}
      </ListGroup>}
      <ListGroup icon={iconShapes.palette} label={t("Aspetto")}>
        <OptionRow icon={iconShapes.moon} title={t("Tema")}>
          <ThemePicker value={preferences.theme} onChange={(theme) => onChange({ theme })} />
        </OptionRow>
        <RowDivider />
        {/* Only with the dark theme: it opens and closes inside the fade of the page (themeTransition.ts). */}
        <View {...themeRow(dark)}><ToggleRow icon={iconShapes.moon} title={t("Modalità AMOLED")} subtitle={t("Sfondo nero puro nel tema scuro.")}
          value={preferences.amoled} onChange={(amoled) => onChange({ amoled })} /></View>
        <RowDivider />
        <MenuSelect panel whole label={t("Animazione dello sfondo")} icon={iconShapes.sparkles} value={preferences.background}
          row={{ title: t("Animazione dello sfondo"), icon: backgroundIcons[preferences.background] }}
          options={backgrounds.map((value) => ({ value, label: t(backgroundLabels[value]),
            icon: <SvgIcon shape={backgroundIcons[value]} size={20} color={colors.onSurfaceVariant} /> }))}
          onChange={(background) => onChange({ background })} />
        {preferences.background !== 'none' && <OptionRow icon={iconShapes.sparkles} title={t("Intensità dello sfondo")}>
          {(() => {
            const shown = intensityPending ?? preferences.backgroundIntensity;
            return <>
              <Text variant="labelLarge">{`${shown}%`}</Text>
              <input type="range" min={backgroundIntensity.min} max={backgroundIntensity.max} step={backgroundIntensity.step}
                aria-label={t("Intensità dello sfondo")} aria-valuetext={`${shown}%`}
                value={shown} data-scale-slider=""
                onChange={(event) => { const value = Number(event.currentTarget.value); setIntensityPending(value === preferences.backgroundIntensity ? null : value); }}
                style={{ ['--fill' as string]: `${shown}%`, ['--on' as string]: colors.primary,
                  ['--off' as string]: colors.primaryContainer }} />
              <Disclosure grow open={intensityPending !== null}><ApplyBar onReset={() => setIntensityPending(null)}
                onApply={() => { if (intensityPending !== null) onChange({ backgroundIntensity: intensityPending }); setIntensityPending(null); }} /></Disclosure>
            </>;
          })()}
        </OptionRow>}
        <RowDivider />
        <OptionRow icon={iconShapes.palette} title={t("Colore")}>
          <ChoiceChips label={t("Modalità colore")} options={colorModeOptions().map((entry) => ({ ...entry, label: t(entry.label) }))} value={preferences.colorMode === 'system' && !hasSystemColors() ? 'palette' : preferences.colorMode} onChange={(value) => value && onChange({ colorMode: value })} />
          {!(preferences.colorMode === 'system' && hasSystemColors()) && <View style={styles.swatches} role="radiogroup" aria-label={t("Colore principale")}>
            {accents.map((accent) => {
              const selected = accent === preferences.accent;
              // Shown colours of the accent (accentSwatches): in light the dots were the text-safe roles, far too dark.
              const dots = accentSwatches(accent, preferences.colorMode, dark);
              return (
                <StateLayerPressable key={accent} layerColor={colors.onSurface} radius={radius.control} accessibilityRole="radio"
                  aria-checked={selected} accessibilityLabel={`${t(accentLabels[accent])}${selected ? t(", selezionato") : ''}`}
                  // `title` is the web tooltip: the swatch carries no visible text.
                  {...({ title: t(accentLabels[accent]) } as object)}
                  onPress={() => onChange({ accent })}
                  style={[styles.swatch, { borderColor: selected ? colors.primary : 'transparent' }]}>
                  <View style={styles.dots}>
                    {dots.map((color, index) => (
                      <View key={index} style={[styles.dot, { backgroundColor: color, marginLeft: index ? -8 : 0 }]} />
                    ))}
                  </View>
                </StateLayerPressable>
              );
            })}
          </View>}
        </OptionRow>
        <RowDivider />
        <OptionRow icon={iconShapes.typeIcon} title={t("Carattere")}>
          <ChoiceChips label={t("Carattere")} options={fontOptions.map((entry) => ({ ...entry, label: t(entry.label) }))} value={preferences.font} onChange={(value) => value && onChange({ font: value })} />
        </OptionRow>
        <RowDivider />
        <OptionRow icon={iconShapes.blocks} title={t("Stile delle icone")}>
          <View style={styles.styleCards} role="radiogroup" aria-label={t("Stile delle icone")}>
            {iconStyles.map((style) => {
              const selected = style === (stylePending ?? preferences.iconStyle);
              return (
                <StateLayerPressable key={style} layerColor={colors.onSurface} radius={radius.card} accessibilityRole="radio"
                  aria-checked={selected} accessibilityLabel={`${t(iconStyleText[style].label)}${selected ? t(", selezionato") : ''}`}
                  onPress={() => setStylePending(style === preferences.iconStyle ? null : style)}
                  style={[styles.styleCard, { borderColor: selected ? colors.primary : colors.outlineVariant, backgroundColor: selected ? colors.primaryContainer : 'transparent' }]}>
                  <View style={styles.preview} aria-hidden>
                    {iconPreview.map((icon) => <CategoryGlyph key={icon} icon={icon} size={24} style={style} />)}
                  </View>
                  <Text variant="labelLarge" style={{ color: selected ? colors.onPrimaryContainer : colors.onSurface }}>{t(iconStyleText[style].label)}</Text>
                </StateLayerPressable>
              );
            })}
          </View>
          <Disclosure grow open={stylePending !== null}><ApplyBar onReset={() => setStylePending(null)}
            onApply={() => { if (stylePending !== null) onChange({ iconStyle: stylePending }); setStylePending(null); }} /></Disclosure>
        </OptionRow>
      </ListGroup>
      <ListGroup icon={iconShapes.settings} label={t("Funzionalità")}>
        <MenuSelect panel whole label={t("Pagina iniziale")} icon={iconShapes.plus} value={startPage}
          row={{ title: t("Pagina iniziale"), icon: startPageIcons[startPage] }}
          options={startPages.filter((value) => (value !== 'lists' || preferences.listsEnabled) && (value !== 'funds' || preferences.fundsEnabled)).map((value) => ({ value, label: t(startPageLabels[value]),
            icon: <SvgIcon shape={startPageIcons[value]} size={20} color={colors.onSurfaceVariant} /> }))}
          onChange={(startPage) => onChange({ startPage })} />
        <RowDivider />
        <ToggleRow icon={iconShapes.rotateCcw} title={t("Abbonamenti")} subtitle={t("Spese che si ripetono. Spenti, quelli salvati contano ancora nei totali.")}
          value={preferences.subscriptionsEnabled} onChange={(subscriptionsEnabled) => onChange({ subscriptionsEnabled })} />
        <RowDivider />
        <ToggleRow icon={iconShapes.users} title={t("Spese condivise")} subtitle={t("Gruppi per dividere le spese. Spenta, i dati restano salvati.")}
          value={preferences.sharedEnabled} onChange={(sharedEnabled) => onChange({ sharedEnabled })} />
        <RowDivider />
        <ToggleRow icon={iconShapes.template} title={t("Templates")} subtitle={t("Spese già pronte in Nuova spesa. Spenti, quelli salvati restano.")}
          value={preferences.templatesShown} onChange={(templatesShown) => onChange({ templatesShown })} />
        <RowDivider />
        <ToggleRow icon={iconShapes.compass} title={t("Viaggio in corso già scelto")} subtitle={t("Mentre sei in viaggio, Nuova spesa lo seleziona da sola. Spento, lo scegli tu ogni volta.")}
          value={preferences.tripPreselected} onChange={(tripPreselected) => onChange({ tripPreselected })} />
        {!desktop && <><RowDivider /><ToggleRow icon={iconShapes.chevronDown} title={t("Scorrimento rapido")} subtitle={t("Una barra laterale da trascinare per scorrere le pagine.")}
          value={preferences.fastScrollbar} onChange={(fastScrollbar) => onChange({ fastScrollbar })} /></>}
        {/* Desktop only: the button that folds the drawer (27 November, on request). */}
        {desktop && <><RowDivider /><ToggleRow icon={iconShapes.sidebarOpen} title={t("Pulsante per comprimere il menu")} subtitle={t("Da computer, in fondo al menu a sinistra. Spento, il menu resta sempre aperto.")}
          value={preferences.drawerToggle} onChange={(drawerToggle) => onChange({ drawerToggle })} /></>}
        {/* Only in the Android app: never in the browser (23 November, on request). */}
        {vibrationAvailable && <><RowDivider /><ToggleRow icon={iconShapes.flash} title={t("Vibrazione")} subtitle={t(vibrationNote)}
          value={preferences.haptics} onChange={(haptics) => onChange({ haptics })} /></>}
        {/* Moved here from "Aspetto" (26 December, on request). Only with an animated background, the one it stops. */}
        {preferences.background !== 'none' && <><RowDivider /><ToggleRow icon={iconShapes.clock} title={t("Pausa dello sfondo animato")} subtitle={t("Dopo 15 secondi senza uso l’animazione si ferma, per consumare meno batteria.")}
          value={preferences.backgroundIdleStop} onChange={(backgroundIdleStop) => onChange({ backgroundIdleStop })} /></>}
      </ListGroup>
      <ListGroup icon={iconShapes.wallet} label={t("Fondi")}>
        <ToggleRow icon={iconShapes.wallet} title={t("Pagina Fondi")} subtitle={t("Fondi, budget e i loro campi. Spenta, i dati restano salvati.")}
          value={preferences.fundsEnabled} onChange={(fundsEnabled) => onChange({ fundsEnabled })} />
        <RowDivider />
        <ToggleRow icon={iconShapes.archive} title={t("Mostra fondi archiviati")} subtitle={t("Nella pagina Fondi, i fondi che non usi più.")} disabled={!preferences.fundsEnabled}
          value={preferences.showArchivedFunds} onChange={(showArchivedFunds) => onChange({ showArchivedFunds })} />
      </ListGroup>
      <ListGroup icon={iconShapes.checklist} label={t("Liste")}>
        <ToggleRow icon={iconShapes.checklist} title={t("Pagina Liste")} subtitle={t("Le liste della spesa nel menu. Spenta, la pagina sparisce e le liste restano salvate.")}
          value={preferences.listsEnabled} onChange={(listsEnabled) => onChange({ listsEnabled })} />
        {/* Here and under "Fondi" from "Nascondi" (26 December, on request). */}
        <RowDivider />
        <ToggleRow icon={iconShapes.archive} title={t("Mostra liste archiviate")} subtitle={t("Nella pagina Liste, le liste già registrate come spesa.")} disabled={!preferences.listsEnabled}
          value={preferences.showArchivedLists} onChange={(showArchivedLists) => onChange({ showArchivedLists })} />
        <RowDivider />
        <OptionRow icon={iconShapes.checklist} title={t("Tipo di lista predefinito")} disabled={!preferences.listsEnabled}>
          <ListTotalModePicker disabled={!preferences.listsEnabled} value={preferences.listTotalMode} onChange={(listTotalMode) => onChange({ listTotalMode })} />
        </OptionRow>
        <RowDivider />
        <OptionRow icon={iconShapes.checklist} title={t("Prodotti non acquistati")} disabled={!preferences.listsEnabled}>
          <SegmentedButtons disabled={!preferences.listsEnabled} label={t("Cosa fare dei prodotti non acquistati")} value={preferences.listUnchecked} onChange={(listUnchecked) => onChange({ listUnchecked })} options={[
            { value: 'include', label: t("Nella spesa"), accessibilityLabel: t("Includi i non acquistati nella spesa") },
            { value: 'move', label: t("In una nuova lista"), accessibilityLabel: t("Sposta i non acquistati in una nuova lista") }]} />
        </OptionRow>
      </ListGroup>
      {/* "Nascondi" (user's request, 29 November): the switches that show or hide a part of a page. */}
      <ListGroup icon={iconShapes.eyeOff} label={t("Nascondi")}>
        <ToggleRow icon={iconShapes.chart} title={t("Mostra andamento del tempo")} subtitle={t("In Analisi e nei viaggi, il grafico delle spese giorno per giorno.")} value={preferences.dashboardTrend}
          onChange={(dashboardTrend) => onChange({ dashboardTrend })} />
        <RowDivider />
        <ToggleRow icon={iconShapes.compass} title={t("Mostra viaggi in corso")} subtitle={t("In Uscite, sotto il totale del mese. Nascosti, li apri dal menu.")}
          value={preferences.tripCard} onChange={(tripCard) => onChange({ tripCard })} />
        <RowDivider />
        <ToggleRow icon={iconShapes.archive} title={t("Mostra abbonamenti annullati")} subtitle={t("Nella pagina Abbonamenti, la sezione Annullati sotto l’elenco.")}
          value={preferences.showCancelledSubscriptions} onChange={(showCancelledSubscriptions) => onChange({ showCancelledSubscriptions })} />
        <RowDivider />
        <ToggleRow icon={iconShapes.info} title={t("Mostra suggerimenti")} subtitle={t("I riquadri informativi nelle pagine.")}
          value={preferences.showTips} onChange={(showTips) => onChange({ showTips })} />
        <RowDivider />
        <ActionRow icon={iconShapes.rotateCcw} title={t("Ripristina suggerimenti")} subtitle={t("Mostra di nuovo quelli chiusi con la X.")}
          arrow={false} disabled={!preferences.showTips} onPress={restoreTips} />
      </ListGroup>
      <AppLockCard requirePin={lockPin} />
      {archiveSections}
      {/* Outlined pill after every section: secondary to the options, still clearly a button. Paper draws the 1 dp
          `outline` border, hover/press state layers and the ripple; the global focus ring follows the radius. */}
      <ResetAllButton phone={phone} onPress={resetAll} />
    </View>
  );
}

// Its own width from medium (until 26 November it was as wide as the two actions of the AI card, now in "Scansioni & AI").
// The launcher icons of the app (the current one read from the app, the choice made through it): three tiles with a preview.
// "Reimposta" / "Applica" under a setting that waits for confirmation: two pills of the same width, as in Morphe.
function ApplyBar({ onReset, onApply }: { onReset: () => void; onApply: () => void }) {
  const { t } = useI18n();
  return (
    <View style={styles.applyBar}>
      <ResetButton style={styles.applyButton} onPress={onReset}>{t("Reimposta")}</ResetButton>
      <ConfirmButton style={styles.applyButton} onPress={onApply}>{t("Applica")}</ConfirmButton>
    </View>
  );
}

function AppIconChoice() {
  const { t } = useI18n();
  const { colors } = useTheme();
  const [current, setCurrent] = useState<AppIcon>(() => { try { return parseAppIcon(androidAppIcons()?.appIcon()) ?? 'default'; } catch { return 'default'; } });
  const [pending, setPending] = useState<AppIcon | null>(null);
  const choose = (icon: AppIcon) => { try { androidAppIcons()?.setAppIcon(icon); setCurrent(icon); } catch { /* the app refused: the choice stays */ } };
  return (
    <View style={{ gap: spacing.md }}>
    <View style={styles.styleCards} role="radiogroup" aria-label={t("Icona dell'app")}>
      {appIcons.map((icon) => {
        const selected = icon === (pending ?? current);
        return (
          <StateLayerPressable key={icon} layerColor={colors.onSurface} radius={radius.card} accessibilityRole="radio" aria-checked={selected}
            accessibilityLabel={`${t(appIconLabels[icon])}${selected ? t(", selezionata") : ''}`} onPress={() => setPending(icon === current ? null : icon)}
            style={[styles.iconTile, { borderColor: selected ? colors.primary : colors.outlineVariant, backgroundColor: selected ? colors.primaryContainer : 'transparent' }]}>
            {icon === 'original' ? <View aria-hidden style={styles.iconPreview}><PixelReceipt width={56} /></View>
              : <View aria-hidden style={[styles.iconPreview, { backgroundColor: appIconColors[icon].background }]}><Logo size={30} color={appIconColors[icon].foreground} /></View>}
            <Text variant="labelLarge" style={{ color: selected ? colors.onPrimaryContainer : colors.onSurface }}>{t(appIconLabels[icon])}</Text>
          </StateLayerPressable>
        );
      })}
    </View>
    <Disclosure grow open={pending !== null}><ApplyBar onReset={() => setPending(null)} onApply={() => { if (pending !== null) choose(pending); setPending(null); }} /></Disclosure>
    </View>
  );
}

function ResetAllButton({ phone, onPress }: { phone: boolean; onPress: () => void }) {
  const { t } = useI18n();
  return <ResetButton style={[styles.reset, phone && styles.resetPhone]} onPress={onPress}>
    {t("Ripristina predefiniti")}
  </ResetButton>;
}

const styles = StyleSheet.create({
  root: { width: '100%', gap: layout.sectionGap },
  reset: { alignSelf: 'flex-start', borderRadius: radius.pill },
  // Phones: as wide as the page, like the actions above it (user's request, 22 November).
  resetPhone: { alignSelf: 'stretch' },
  applyBar: { flexDirection: 'row', gap: spacing.md },
  applyButton: { flex: 1, minWidth: 0, borderRadius: radius.pill },
  styleCards: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  styleCard: { flexGrow: 1, flexBasis: 140, minWidth: 0, gap: spacing.xs, padding: spacing.md, borderWidth: 2, borderRadius: radius.card },
  iconTile: { flexGrow: 1, flexBasis: 96, minWidth: 0, alignItems: 'center', gap: spacing.sm, padding: spacing.md, borderWidth: 2, borderRadius: radius.card },
  iconPreview: { width: 56, height: 56, borderRadius: 16, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  preview: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', alignContent: 'center', gap: spacing.sm, minHeight: 32, marginBottom: spacing.xs },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  swatch: { minHeight: layout.minTouch, minWidth: layout.minTouch, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.sm, borderWidth: 2, borderRadius: radius.control },
  dots: { flexDirection: 'row', alignItems: 'center' },
  dot: { width: 24, height: 24, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(128,128,128,0.4)' },
});
