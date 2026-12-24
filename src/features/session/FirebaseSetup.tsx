import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { HelperText, Text, TextInput, useTheme } from 'react-native-paper';
import { BackButton } from '../../components/BackButton';
import { Button } from '../../components/Button';
import { Disclosure } from '../../components/Disclosure';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { useSnackbar } from '../../components/SnackbarHost';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { useI18n } from '../../i18n/I18nProvider';
import type { FirebaseWebConfig } from '../../services/backendConfig';
import { parseFirebaseConfig, sameFirebaseProject, type CustomFirebaseTarget } from '../../services/customFirebase';
import { inputOutline, radius, spacing } from '../../theme/tokens';
import { openExternal } from '../../services/browserLinks';
import { androidGoogleClientId } from '../../services/androidApp';
import { Section } from './Guide';
import { useSizeClass } from '../../theme/useSizeClass';
import { copyText, firebaseConsoleUrl, rulesUrl, switchFirebase } from './firebaseConnection';

const copyIcon = ({ size, color }: { size: number; color: string }) => <SvgIcon shape={iconShapes.copy} size={size} color={color} />;

// The Rules text, fetched when a page that offers to copy it opens (a static file of the site, no data involved), so
// that the copy itself happens right inside the tap.
function useRulesText(): string | null {
  const [rules, setRules] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    fetch(rulesUrl(), { cache: 'no-cache' }).then((response) => response.ok ? response.text() : null)
      .then((text) => { if (live && text && text.includes('service cloud.firestore')) setRules(text); }, () => {});
    return () => { live = false; };
  }, []);
  return rules;
}

function useCopy() {
  const notify = useSnackbar();
  return (text: string | null) => {
    if (!text) { notify('Copia non riuscita: apri il file e copialo a mano.', 'error'); return; }
    void copyText(text).then((done) => notify(done ? 'Copiato.' : 'Copia non riuscita: apri il file e copialo a mano.', done ? 'success' : 'error'));
  };
}

// One numbered step: a short title, where to go in the console, what to do there and, when useful, why it is needed.
// `opens` (24 December, on request: six steps all open were a wall of text with empty areas): the row opens and closes the
// instructions, so the whole path is visible at a glance. Steps are independent: opening one never moves the row just tapped.
// Without it the step is always open. The text is aligned with the title only where there is width to spare.
function Step({ index, title, where, children, why, opens }: { index: number; title: string; where?: string; children?: ReactNode; why?: string; opens?: 'open' | 'closed' }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const wide = useSizeClass() !== 'compact';
  const [open, setOpen] = useState(opens !== 'closed');
  const muted = { color: colors.onSurfaceVariant };
  const head = <>
    <View style={[styles.badge, { backgroundColor: open ? colors.primary : colors.primaryContainer }]}>
      <Text variant="labelLarge" style={{ color: open ? colors.onPrimary : colors.onPrimaryContainer }}>{index}</Text>
    </View>
    <View style={styles.stepTitle}>
      <Text variant="titleMedium" style={styles.strong}>{title}</Text>
      {where && <Text variant="bodyMedium" style={{ color: colors.primary }}>{where}</Text>}
    </View>
    {opens && <SvgIcon shape={open ? iconShapes.chevronUp : iconShapes.chevronDown} size={24} color={colors.onSurfaceVariant} />}
  </>;
  const body = (children || why) && (
    <View style={[styles.stepBody, wide && styles.stepBodyWide]}>
      {children}
      {why && <Text variant="bodyMedium" style={muted}><Text variant="bodyMedium" style={[styles.strong, muted]}>{t("Perché serve:")}</Text> {why}</Text>}
    </View>
  );
  return (
    <View style={index > 1 && [styles.divided, { borderTopColor: colors.outlineVariant }]} role="listitem">
      <View role="heading" aria-level={3}>
        {opens
          ? <StateLayerPressable layerColor={colors.onSurface} accessibilityRole="button" aria-expanded={open}
            onPress={() => setOpen(!open)} style={[styles.stepHead, styles.stepButton]}>{head}</StateLayerPressable>
          : <View style={styles.stepHead}>{head}</View>}
      </View>
      {opens ? <Disclosure grow open={open} appear={false}>{body}</Disclosure> : body}
    </View>
  );
}

// A paragraph of a step (instructions in the words of the Firebase console).
function Line({ children, muted = false, color }: { children: ReactNode; muted?: boolean; color?: string }) {
  const { colors } = useTheme();
  return <Text variant="bodyMedium" style={color ? { color } : muted ? { color: colors.onSurfaceVariant } : undefined}>{children}</Text>;
}

// Something to take to the console, with its actions on the same row (under it when they do not fit).
function ValueRow({ value, caption, selectable = false, children }: { value: string; caption?: string; selectable?: boolean; children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.value, { backgroundColor: colors.surfaceVariant }]}>
      <View style={styles.valueText}>
        {caption && <Text variant="labelMedium" style={{ color: colors.onSurfaceVariant }}>{caption}</Text>}
        <Text variant="bodyMedium" selectable={selectable} style={{ color: colors.onSurface }}>{value}</Text>
      </View>
      <View style={styles.valueActions}>{children}</View>
    </View>
  );
}

// A value to type elsewhere (domain, collection, UID): shown in full, selectable, with a copy button. `caption`: what
// the value is, when the step asks for several.
function CopyValue({ label, value, caption }: { label: string; value: string; caption?: string }) {
  const { t } = useI18n();
  const copy = useCopy();
  return (
    <ValueRow value={value} caption={caption} selectable>
      <Button mode="text" compact icon={copyIcon} accessibilityLabel={t("Copia {p0}", { p0: label })} onPress={() => copy(value)}>{t("Copia")}</Button>
    </ValueRow>
  );
}

function RulesActions() {
  const { t } = useI18n();
  const rules = useRulesText();
  const copy = useCopy();
  return (
    <ValueRow value={t("Regole di Nummo")}>
      <Button mode="text" compact onPress={() => openExternal(rulesUrl())}>{t("Apri il file")}</Button>
      <Button mode="text" compact icon={copyIcon} accessibilityLabel={t("Copia le regole")} onPress={() => copy(rules)}>{t("Copia")}</Button>
    </ValueRow>
  );
}

// `color`: the text colour on the filled card.
function Bullet({ children, color }: { children: ReactNode; color?: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.bullet} role="listitem">
      <Text variant="bodyMedium" aria-hidden style={{ color: color ?? colors.onSurfaceVariant }}>•</Text>
      <Text variant="bodyMedium" style={[styles.bulletText, color ? { color } : undefined]}>{children}</Text>
    </View>
  );
}

type ConnectProps = {
  target: CustomFirebaseTarget;
  // The project connected from this browser, if any, and the one built into the demo (null in a cloud build).
  connected: FirebaseWebConfig | null;
  site: FirebaseWebConfig | null;
  signedIn: boolean;
  onCancel: () => void;
};

const configFieldId = 'firebase-config';

// «Collega il tuo Firebase»: a shortcut for a project already set up, then six short steps in the Firebase console. Copying the
// configuration is the last one, so that the field and «Collega» follow it. Console names in Italian with the English ones in
// brackets: the console may be in either language. The look of the first screens (24 December, on request): the shortcut is the
// filled card, beside the glass card of who starts from zero. Saved in this browser only; the page reloads on the new project.
export function FirebaseConnect({ target, connected, site, signedIn, onCancel }: ConnectProps) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const muted = { color: colors.onSurfaceVariant };
  const onFilled = colors.onPrimaryContainer;
  const [text, setText] = useState('');
  const [error, setError] = useState<{ message: string; fields?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const host = window.location.hostname;
  const [nativeClient] = useState(() => target === 'cloud' ? androidGoogleClientId() : null);
  const run = (config: FirebaseWebConfig | null) => {
    setBusy(true); setError(null);
    void switchFirebase(config, signedIn).then((failure) => { if (failure) { setError({ message: failure }); setBusy(false); } });
  };
  const connect = () => {
    const parsed = parseFirebaseConfig(text, target);
    if ('error' in parsed) { setError({ message: parsed.error, fields: parsed.fields }); return; }
    if (connected && sameFirebaseProject(parsed.config, connected)) { setError({ message: 'Questo progetto è già collegato.' }); return; }
    // The built-in project needs no saved configuration.
    run(site && sameFirebaseProject(parsed.config, site) ? null : parsed.config);
  };
  return (
    <View style={[styles.wrap, styles.withBack]}>
      <BackButton disabled={busy} onPress={onCancel} />
      <View style={styles.intro}>
        <Text variant="headlineMedium" style={styles.title} accessibilityRole="header" aria-level={1}>{t("Collega il tuo Firebase")}</Text>
        <Text variant="bodyLarge" style={muted}>
          {t("Con un progetto Firebase tuo, le spese si salvano nel tuo account Google e le ritrovi su ogni dispositivo. Solo tu puoi aprirle.")}</Text>
      </View>
      {connected && (
        <Section title={t("Progetto collegato")} style={styles.connected}>
          <Text variant="bodyMedium">{t(nativeClient ? "Questa app usa il tuo progetto {p0}." : "Questo browser usa il tuo progetto {p0}.", { p0: connected.projectId })}</Text>
          {site && <View style={styles.start}>
            <Button mode="outlined" disabled={busy} onPress={() => run(null)}>{t("Torna al progetto di questo sito")}</Button>
          </View>}
        </Section>
      )}
      <View style={styles.choices}>
        <View role="region" aria-label={t("Hai già configurato tutto?")} style={[styles.filled, styles.choice, { backgroundColor: colors.primaryContainer }]}>
          <Text variant="titleMedium" style={[styles.strong, { color: onFilled }]} accessibilityRole="header" aria-level={2}>{t("Hai già configurato tutto?")}</Text>
          <Line color={onFilled}>{t("Non rifare i passaggi: ti basta incollare la configurazione.")}</Line>
          <View role="list" style={styles.bullets}>
            <Bullet color={onFilled}>{t("Nella Console Firebase apri il tuo progetto: ingranaggio → Impostazioni progetto (Project settings) → Le tue app (Your apps).")}</Bullet>
            <Bullet color={onFilled}>{t("Copia il blocco firebaseConfig dell'app Web, incollalo in fondo a questa pagina e premi «Collega».")}</Bullet>
            <Bullet color={onFilled}>{t("Accedi con lo stesso account Google.")}</Bullet>
          </View>
          <Line color={onFilled}>{t(nativeClient ? "Se è la prima volta che usi il progetto da questa app, controlla anche il passaggio 3." : "Se è la prima volta che usi il progetto da questo indirizzo, controlla anche il passaggio 3.")}</Line>
          <View style={styles.bottom}>
            <Button mode="contained" disabled={busy} onPress={() => document.getElementById(configFieldId)?.focus()}>{t("Incolla la configurazione")}</Button>
          </View>
        </View>
        <Section title={t("È la prima volta?")} style={[styles.roomy, styles.choice]}>
          <View role="list" style={styles.bullets}>
            <Bullet>{t("Ti servono un account Google e circa 10 minuti.")}</Bullet>
            <Bullet>{t("Basta il piano gratuito di Firebase («Spark»): non serve una carta di credito.")}</Bullet>
            <Bullet>{t("Le spese della modalità Standard restano su questo dispositivo: dopo il collegamento le porti nel tuo Firebase da Archiviazione e backup.")}</Bullet>
            <Bullet>{t(nativeClient ? "Apri la Console Firebase nel browser e torna a Nummo per incollare la configurazione." : "Tieni aperte due schede: questa e la Console Firebase.")}</Bullet>
          </View>
          <View style={styles.bottom}>
            <Button mode="outlined" onPress={() => openExternal(firebaseConsoleUrl)}>{t("Apri la Console Firebase")}</Button>
          </View>
        </Section>
      </View>
      <Section title={t("Nella Console Firebase")} style={[styles.stepsCard, styles.stepsFlush]}>
        <View role="list" style={styles.steps}>
          <Step index={1} opens="open" title={t("Crea il progetto")}>
            <Line>{t("Premi «Crea un progetto» (Create a project) e dagli un nome, per esempio «nummo-tuonome». Google Analytics non serve: puoi disattivarlo.")}</Line>
          </Step>
          <Step index={2} opens="closed" title={t("Attiva l'accesso con Google")} where={t("Authentication → Metodo di accesso (Sign-in method)")}
            why={t("entri in Nummo con il tuo account Google.")}>
            <Line>{t("Apri Authentication dal menu a sinistra e premi «Inizia» (Get started). Scegli Google, attivalo, seleziona la tua email come email di assistenza e premi «Salva» (Save).")}</Line>
          </Step>
          <Step index={3} opens="closed" title={t(nativeClient ? "Autorizza Nummo per l’accesso Android" : "Autorizza questo indirizzo")}
            where={t(nativeClient ? "Authentication → Metodo di accesso (Sign-in method) → Google" : "Authentication → Impostazioni (Settings) → Domini autorizzati (Authorized domains)")}
            why={nativeClient ? t("il tuo progetto deve accettare il client OAuth pubblico dell’app Android.") : t("il tuo progetto accetta l'accesso con Google solo dagli indirizzi che autorizzi tu. Senza questo passaggio compare «Questo indirizzo non è tra i domini autorizzati del progetto Firebase». Autorizzarlo vuol dire fidarsi della versione di Nummo pubblicata qui.")}>
            {nativeClient ? <>
              <Line>{t("Apri «Safelist client IDs from external projects», aggiungi l’ID client qui sotto e salva.")}</Line>
              <CopyValue label={t("ID client OAuth")} value={nativeClient} />
              <Line muted>{t("Per usare anche il sito dal browser, aggiungi il dominio seguente in Authentication → Impostazioni → Domini autorizzati.")}</Line>
            </> : <Line>{t("Premi «Aggiungi dominio» (Add domain) e incolla:")}</Line>}
            <CopyValue label={t("indirizzo")} value={host} />
          </Step>
          <Step index={4} opens="closed" title={t("Crea il database")} where="Firestore Database" why={t("è dove si salvano le tue spese.")}>
            <Line>{t("Aprilo dal menu a sinistra e premi «Crea database» (Create database). Scegli una località in Europa: non si può cambiare dopo. Poi scegli la modalità di produzione (production mode), non quella di prova.")}</Line>
          </Step>
          <Step index={5} opens="closed" title={t("Pubblica le regole di Nummo")} where={t("Firestore Database → Regole (Rules)")}
            why={t("le regole fanno entrare solo te e controllano che i dati salvati siano corretti.")}>
            <Line>{t("Cancella tutto il testo che c'è, incolla le regole di Nummo e premi «Pubblica» (Publish).")}</Line>
            <RulesActions />
          </Step>
          <Step index={6} opens="closed" title={t("Registra l'app web e copia la configurazione")} where={t("Panoramica del progetto (Project Overview)")}
            why={t("dice a Nummo qual è il tuo progetto. Questi valori non sono una password: i dati li proteggono il tuo accesso Google e le regole di Nummo.")}>
            <Line>{t("Premi l'icona </> (Web). Scrivi un nome qualsiasi, lascia non spuntato «Configura anche Firebase Hosting» e premi «Registra app» (Register app).")}</Line>
            <Line>{t("Firebase mostra un blocco che inizia con «const firebaseConfig = {»: copialo tutto, graffe comprese, e incollalo qui sotto.")}</Line>
            <Line muted>{t("Se l'hai chiuso: ingranaggio accanto a «Panoramica del progetto» → Impostazioni progetto (Project settings) → Le tue app (Your apps).")}</Line>
          </Step>
        </View>
      </Section>
      <Section title={t("Incolla e collega")} style={styles.roomy}>
        <TextInput nativeID={configFieldId} mode="outlined" outlineStyle={inputOutline} multiline numberOfLines={6} value={text} disabled={busy} error={error !== null && error.fields !== undefined}
          label={t("firebaseConfig")} accessibilityLabel={t("Configurazione del progetto Firebase")}
          placeholder={'const firebaseConfig = {\n  apiKey: "…",\n  authDomain: "…",\n  projectId: "…",\n  appId: "…"\n};'}
          autoCapitalize="none" autoCorrect={false} spellCheck={false} style={styles.code}
          onChangeText={(value) => { setText(value); setError(null); }} />
        {error && <HelperText type="error" accessibilityRole="alert" style={styles.helper}>{t(error.message, { p0: error.fields ?? '' })}</HelperText>}
        <Text variant="bodyMedium" style={muted}>
          {t(nativeClient ? "La configurazione resta salvata in questa app. Dopo il collegamento accedi con Google. La prima volta manca solo un ultimo passaggio: te lo indica Nummo." : "La configurazione resta salvata in questo browser. Dopo il collegamento accedi con Google. La prima volta manca solo un ultimo passaggio: te lo indica Nummo.")}</Text>
        <View style={styles.actions}>
          <Button mode="contained" disabled={busy || text.trim() === ''} loading={busy} onPress={connect} style={styles.action} contentStyle={styles.button}>{t("Collega")}</Button>
          <Button mode="outlined" disabled={busy} onPress={onCancel} style={styles.action} contentStyle={styles.button}>{t("Annulla")}</Button>
        </View>
      </Section>
    </View>
  );
}

type OwnerProps = {
  project: string; uid: string; email: string | null; busy: boolean; error: string | null; checking: boolean;
  onCheck: () => void; onChangeProject: () => void; onSignOut: () => void;
};

// Signed in to a project connected from this browser, but not (yet) its owner: the last step happens in the console,
// because a client can never appoint the owner (Rules). Also shown while the Rules are not published.
export function OwnerSetup({ project, uid, email, busy, error, checking, onCheck, onChangeProject, onSignOut }: OwnerProps) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const muted = { color: colors.onSurfaceVariant };
  return (
    <View style={styles.wrap}>
      <View style={styles.intro}>
        <Text variant="headlineMedium" style={styles.title} accessibilityRole="header" aria-level={1}>{t("Ultimo passaggio")}</Text>
        <Text variant="bodyLarge" style={muted}>
          {email
            ? t("Indica nel progetto {p0} che l'account {p1} è il proprietario di questo Nummo.", { p0: project, p1: email })
            : t("Indica nel progetto {p0} che questo account è il proprietario di questo Nummo.", { p0: project })}</Text>
        <Text variant="bodyMedium" style={muted}>
          {t("Nummo non può farlo da solo: le regole impediscono a chiunque di nominarsi proprietario, così nessun altro può farlo al posto tuo.")}</Text>
      </View>
      <Section title={t("Nella Console Firebase")} style={styles.stepsCard}>
        <View role="list" style={styles.steps}>
          <Step index={1} title={t("Controlla le regole")}>
            <Line>{t("Se non l'hai già fatto, in Firestore Database → «Regole» (Rules) incolla le regole di Nummo e premi «Pubblica» (Publish).")}</Line>
            <RulesActions />
          </Step>
          <Step index={2} title={t("Crea il documento del proprietario")}>
            <Line>{t("Firestore Database → scheda «Dati» (Data) → «Avvia raccolta» (Start collection), poi compila:")}</Line>
            <CopyValue label={t("ID raccolta")} caption={t("ID raccolta (Collection ID)")} value="config" />
            <CopyValue label={t("ID documento")} caption={t("ID documento (Document ID): scrivilo tu, non premere «ID automatico»")} value="owner" />
            <CopyValue label={t("nome del campo")} caption={t("Campo (Field), tipo string")} value="uid" />
            <CopyValue label={t("UID")} caption={t("Valore (Value)")} value={uid} />
            <Line>{t("Poi premi «Salva» (Save).")}</Line>
          </Step>
          <Step index={3} title={t("Torna qui e premi «Controlla di nuovo»")} />
        </View>
        <Text variant="bodySmall" style={muted}>
          {t("Se non funziona: controlla che l'ID documento sia esattamente «owner», che il tipo del campo sia string e che il valore non abbia spazi. Se il proprietario è già un altro account, esci e accedi con quello.")}</Text>
        {error && <HelperText type="error" accessibilityRole="alert" style={styles.helper}>{t(error)}</HelperText>}
        <View style={styles.actions}>
          <Button mode="contained" disabled={busy || checking} loading={checking} onPress={onCheck} style={styles.action} contentStyle={styles.button}>{t("Controlla di nuovo")}</Button>
          <Button mode="outlined" disabled={busy} onPress={onChangeProject} style={styles.action} contentStyle={styles.button}>{t("Cambia progetto Firebase")}</Button>
          <Button mode="text" disabled={busy} onPress={onSignOut} style={styles.action} contentStyle={styles.button}>{t("Esci")}</Button>
        </View>
      </Section>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', maxWidth: 880, alignSelf: 'center', gap: spacing.lg, paddingTop: spacing.xl },
  // With «Torna indietro» on top, as in the guide: the button takes the place of the top padding.
  withBack: { paddingTop: 0 },
  intro: { gap: spacing.sm, paddingHorizontal: spacing.sm, paddingBottom: spacing.sm },
  title: { fontWeight: '700', letterSpacing: -0.3 },
  // Side by side when both fit, as Standard and Advanced on the mode choice.
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.lg },
  choice: { flexGrow: 1, flexShrink: 1, flexBasis: 320, minWidth: 0 },
  filled: { borderRadius: radius.group, gap: spacing.lg, padding: spacing.xl },
  roomy: { gap: spacing.lg, padding: spacing.xl },
  // The buttons of the two cards sit on the same line.
  bottom: { alignSelf: 'flex-start', marginTop: 'auto' },
  // One line when it fits: the title, then the project.
  connected: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: spacing.lg, rowGap: spacing.xs, paddingHorizontal: spacing.xl },
  stepsCard: { gap: spacing.sm, paddingHorizontal: spacing.xl, paddingTop: spacing.xl, paddingBottom: spacing.md },
  // The last row ends the card, whose corners clip its highlight.
  stepsFlush: { paddingBottom: 0, overflow: 'hidden' },
  steps: {},
  divided: { borderTopWidth: 1 },
  stepHead: { flexDirection: 'row', gap: spacing.md, alignItems: 'center', minHeight: 64, paddingVertical: spacing.md },
  // The highlight is square and flush with the card, as in the product rows of a list (24 December, on request).
  stepButton: { marginHorizontal: -spacing.xl, paddingHorizontal: spacing.xl },
  badge: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  stepTitle: { flex: 1, minWidth: 0 },
  stepBody: { gap: spacing.md, paddingTop: spacing.xs, paddingBottom: spacing.lg },
  stepBodyWide: { paddingLeft: 32 + spacing.md },
  strong: { fontWeight: '700' },
  bullets: { gap: spacing.md },
  bullet: { flexDirection: 'row', gap: spacing.sm },
  bulletText: { flex: 1, minWidth: 0 },
  value: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: spacing.sm, borderRadius: radius.tile, paddingLeft: spacing.lg, paddingRight: spacing.sm, paddingVertical: spacing.xs },
  valueText: { flexGrow: 1, flexShrink: 1, flexBasis: 120, minWidth: 0, paddingVertical: spacing.xs },
  valueActions: { flexDirection: 'row', alignItems: 'center', marginLeft: 'auto' },
  code: { minHeight: 140 },
  helper: { paddingHorizontal: 0 },
  // Side by side when they fit.
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  action: { flexGrow: 1, flexBasis: 220 },
  button: { minHeight: 48 },
  start: { alignSelf: 'flex-start' },
});
