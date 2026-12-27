import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { HelperText, Text, useTheme } from 'react-native-paper';
import { TextField } from '../../components/TextField';
import { Button, CancelButton, ConfirmButton } from '../../components/Button';
import { DialogFrame, dialogFrameStyles } from '../../components/DialogFrame';
import { ActionRow, ListGroup, OptionRow, PlainRow, RowBody, ToggleRow } from '../../components/ActionList';
import { MenuSelect } from '../../components/MenuSelect';
import { Spinner } from '../../components/Spinner';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { aiProviderLabels, aiProviders, pdfPermission, recommendedModel, textPermission, withAiKey } from '../../domain/receiptAi';
import { useI18n } from '../../i18n/I18nProvider';
import { layout, radius, spacing } from '../../theme/tokens';
import type { DataStore } from '../../services/dataStore';
import { useReceiptAi } from './aiSettings';
import { ChatSettings } from './ChatHistory';
import { useAiModels } from './useAiModels';

// A key is never shown, not even its end or its length (user's request, 26 December).
const maskedKey = '•'.repeat(12);

// The key: a field while it is being written, then a hidden row that edits or forgets it. The field closes only when asked ("Fine" or
// Enter): closing on blur would move the rows under the finger that is pressing the next one. "Modifica" starts from an empty field and
// the key in use stays until "Fine". A key that is not remembered is lost at the next start: "Fine" says so and offers to keep it (28 December).
function KeyRow({ enabled }: { enabled: boolean }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const { apiKey, setApiKey, forgetApiKey, remembered, rememberApiKey } = useReceiptAi();
  const [asking, setAsking] = useState(false);
  const [writing, setWriting] = useState(apiKey === '');
  const [replacement, setReplacement] = useState<string | null>(null);
  if (!writing && replacement === null && apiKey.trim() !== '') return <><PlainRow icon={iconShapes.key} title={t("Chiave API")} subtitle={maskedKey} trailing={<View style={styles.keyIcons}>
    <RowIcon icon={iconShapes.pencil} label={t("Modifica la chiave")} color={colors.primary} disabled={!enabled} onPress={() => setReplacement('')} />
    <RowIcon icon={iconShapes.trash} label={t("Dimentica la chiave")} color={colors.error} onPress={() => { forgetApiKey(); setWriting(true); }} />
  </View>} />
    <DialogFrame visible={asking} title={t("Ricordare la chiave?")} onDismiss={() => setAsking(false)} actions={<>
      <CancelButton style={dialogFrameStyles.equal} onPress={() => setAsking(false)}>{t("Non ora")}</CancelButton>
      <ConfirmButton style={dialogFrameStyles.equal} onPress={() => { rememberApiKey(true); setAsking(false); }}>{t("Ricorda")}</ConfirmButton>
    </>}>
      <Text variant="bodyMedium">{t("Se non la ricordi, dovrai reinserirla quando riapri o aggiorni Nummo. Se la ricordi, resta salvata su questo dispositivo: fallo solo se è tuo.")}</Text>
    </DialogFrame></>;
  const value = replacement ?? apiKey;
  const done = () => {
    if (!value.trim()) return;
    if (replacement !== null) setApiKey(replacement);
    setReplacement(null); setWriting(false);
    // A text that cannot be a key would not be saved: nothing to offer.
    if (!remembered && withAiKey({}, 'key', value).key) setAsking(true);
  };
  return <OptionRow icon={iconShapes.key} title={t("Chiave API")}>
    <TextField label={replacement === null ? t("Incolla qui la chiave") : t("Incolla qui la nuova chiave")} accessibilityLabel={t("Chiave API")} value={value}
      onChangeText={replacement === null ? setApiKey : setReplacement} disabled={!enabled} autoFocus={replacement !== null}
      onSubmitEditing={done} secureTextEntry autoComplete="off" autoCapitalize="none" autoCorrect={false} spellCheck={false} />
    {(replacement !== null || apiKey !== '') && <View style={styles.keyActions}>
      {replacement !== null ? <Button mode="text" onPress={() => setReplacement(null)}>{t("Annulla")}</Button>
        : <Button mode="text" textColor={colors.error} accessibilityLabel={t("Dimentica la chiave")} onPress={forgetApiKey}>{t("Dimentica")}</Button>}
      <Button mode="contained-tonal" style={styles.pill} disabled={!enabled || !value.trim()} onPress={done}>{t("Fine")}</Button>
    </View>}
  </OptionRow>;
}

// A round icon button at the end of a row.
function RowIcon({ icon, label, color, disabled, onPress }: { icon: string; label: string; color: string; disabled?: boolean; onPress: () => void }) {
  return <StateLayerPressable layerColor={color} radius={radius.pill} accessibilityRole="button" accessibilityLabel={label} {...({ title: label } as object)}
    disabled={disabled} onPress={onPress} style={styles.icon}><SvgIcon shape={icon} size={22} color={color} /></StateLayerPressable>;
}

// "Impostazioni AI" of Scansioni & AI: one switch, destination and model for the chat and the scan (26 December, on request, chosen among six drawings): what is on,
// then rows as in Impostazioni in three groups, the connection, the names shared and what may be sent.
// Keep existing selections even when a catalog changes.
export function ReceiptAiCard({ backend }: { backend: DataStore }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const ai = useReceiptAi();
  const { enabled, provider, model } = ai.settings;
  // A consent counts only for what it was given for: the same service and the same names.
  const pdfAllowed = ai.settings.pdfConsent === pdfPermission(ai.settings);
  const textAllowed = ai.settings.textConsent === textPermission(ai.settings);
  const granted = ai.consented || pdfAllowed || textAllowed;
  const list = useAiModels(ai.settings, enabled ? ai.apiKey : '', true);
  // With no model chosen yet, a fresh list proposes a small one that reads pictures; a name already written is kept.
  const { change } = ai;
  useEffect(() => {
    if (provider === 'none' || model !== '' || list.status !== 'ready') return;
    const recommended = recommendedModel(provider, list.models);
    if (recommended) change({ model: recommended });
  // Only when a list arrives: emptying the field afterwards must not fill it again.
  }, [list.models]);
  const recommended = provider === 'none' ? null : recommendedModel(provider, list.models);
  const modelOptions = useMemo(() => {
    const names = model !== '' && !list.models.includes(model) ? [model, ...list.models] : list.models;
    return names.map((name) => ({ value: name, label: name === recommended ? t("{p0} (consigliato)", { p0: name }) : name }));
  }, [model, list.models, recommended, t]);
  const options = [...aiProviders.map((value) => ({ value, label: aiProviderLabels[value] })), { value: 'none' as const, label: t("Nessuno") }];
  // Images, PDFs and messages are each allowed at their first sending; here only taken back.
  const sending = (given: boolean, label: string, revoke: () => void) => given
    ? <Button mode="text" compact accessibilityLabel={label} onPress={revoke}>{t("Revoca")}</Button>
    : <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{t("Al primo invio")}</Text>;
  return <>
    <ListGroup icon={iconShapes.flash} label={t("Intelligenza artificiale")}>
      <ToggleRow icon={iconShapes.sparkles} title={t("AI")} subtitle={t("Scrivi o detta più spese, oppure leggi una foto, uno screenshot o un PDF.")}
        value={enabled} onChange={(value) => ai.change(value ? { enabled: true } : { enabled: false, consent: '', pdfConsent: '', textConsent: '' })} />
    </ListGroup>
    {/* With the AI off nothing can be set, only the key forgotten. */}
    <ListGroup icon={iconShapes.sparkles} label={t("Collegamento")}>
      <MenuSelect panel whole label={t("Servizio AI")} icon={iconShapes.sparkles} row={{ title: t("Servizio AI"), icon: iconShapes.sparkles, beside: true }}
        options={options} value={provider} disabled={!enabled}
        onChange={(next) => {
          if (next !== provider) ai.change({ provider: next, model: '', consent: '', textConsent: '', pdfConsent: '' });
        }} />
      {provider !== 'none' && <KeyRow key={ai.destination} enabled={enabled} />}
      {provider !== 'none' && <ToggleRow icon={iconShapes.lock} title={t("Ricorda la chiave")}
        subtitle={ai.remembered ? t("Salvata su questo dispositivo.") : t("Ora resta in memoria fino alla ricarica, alla chiusura o all’uscita dall’account.")}
        value={ai.remembered} disabled={!enabled || (!ai.remembered && !ai.apiKey.trim())} onChange={ai.rememberApiKey} />}
      {ai.keyStorageError && <RowBody><HelperText type="error" accessibilityRole="alert" style={styles.flush}>
        {t("Il browser non ha aggiornato la chiave salvata. Riprova.")}</HelperText></RowBody>}
      {provider !== 'none' && <View style={styles.model}>
        <MenuSelect panel whole style={styles.grow} label={t("Modello")} icon={iconShapes.settings}
          row={{ title: t("Modello"), icon: iconShapes.settings, beside: true,
            empty: list.status === 'loading' ? t("Carico i modelli disponibili…") : ai.apiKey.trim() ? t("Da scegliere") : t("Prima inserisci la chiave") }}
          options={modelOptions} value={model} disabled={!enabled || modelOptions.length === 0} onChange={(value) => ai.change({ model: value })} />
        {list.status === 'loading' ? <View style={styles.refresh}><Spinner size={20} label={t("Carico i modelli disponibili…")} /></View>
          : (list.status === 'ready' || list.status === 'error') && <View style={styles.refreshButton}>
            <RowIcon icon={iconShapes.sync} label={t("Aggiorna modelli")} color={colors.primary} onPress={list.retry} /></View>}
      </View>}
      {list.status === 'error' && <RowBody>
        <HelperText type="error" accessibilityRole="alert" style={styles.flush}>{t(list.error)}</HelperText>
      </RowBody>}
    </ListGroup>
    {provider !== 'none' && enabled && <ListGroup icon={iconShapes.tag} label={t("Nomi da condividere")}>
      <ToggleRow icon={iconShapes.tag} title={t("Categorie")} subtitle={t("Scansione e testo")} value={ai.settings.shareCategories}
        onChange={(shareCategories) => ai.change({ shareCategories, consent: '', pdfConsent: '', textConsent: '' })} />
      <ToggleRow icon={iconShapes.wallet} title={t("Fondi")} subtitle={t("Solo con il testo")} value={ai.settings.shareFunds}
        onChange={(shareFunds) => ai.change({ shareFunds, textConsent: '' })} />
      <ToggleRow icon={iconShapes.users} title={t("Gruppi")} subtitle={t("Solo con il testo")} value={ai.settings.shareGroups}
        onChange={(shareGroups) => ai.change({ shareGroups, textConsent: '' })} />
    </ListGroup>}
    {provider !== 'none' && enabled && <ListGroup icon={iconShapes.shield} label={t("Invii autorizzati")}>
      <PlainRow icon={iconShapes.image} title={t("Immagini")} trailing={sending(ai.consented, t("Revoca immagini"), () => ai.change({ consent: '' }))} />
      {provider === 'groq' ? <PlainRow icon={iconShapes.file} title={t("PDF")} subtitle={t("Con Groq usa uno screenshot del PDF.")} />
        : <PlainRow icon={iconShapes.file} title={t("PDF")} trailing={sending(pdfAllowed, t("Revoca PDF"), () => ai.change({ pdfConsent: '' }))} />}
      <PlainRow icon={iconShapes.pencil} title={t("Testo")} trailing={sending(textAllowed, t("Revoca testo"), () => ai.change({ textConsent: '' }))} />
      {granted && <ActionRow tone="error" icon={iconShapes.shieldOff} title={t("Revoca tutto")} subtitle={t("Toglie le autorizzazioni e i nomi condivisi.")} arrow={false}
        onPress={() => ai.change({ consent: '', pdfConsent: '', textConsent: '', shareCategories: false, shareFunds: false, shareGroups: false })} />}
    </ListGroup>}
    <ChatSettings backend={backend} />
  </>;
}

const styles = StyleSheet.create({
  pill: { borderRadius: radius.pill },
  flush: { paddingHorizontal: 0 },
  keyActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm },
  model: { flexDirection: 'row', alignItems: 'center' },
  grow: { flex: 1, minWidth: 0 },
  keyIcons: { flexDirection: 'row', marginRight: -spacing.sm },
  icon: { width: layout.minTouch, height: layout.minTouch, alignItems: 'center', justifyContent: 'center' },
  refreshButton: { marginRight: spacing.sm },
  refresh: { width: layout.minTouch, height: layout.minTouch, marginRight: spacing.sm, alignItems: 'center', justifyContent: 'center' },
});
