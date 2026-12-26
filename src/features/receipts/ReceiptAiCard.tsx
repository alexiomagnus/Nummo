import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { ActivityIndicator, HelperText, Text, useTheme } from 'react-native-paper';
import { TextField } from '../../components/TextField';
import { Button } from '../../components/Button';
import { ActionRow, ListGroup, RowBody, RowDivider, ToggleRow } from '../../components/ActionList';
import { iconShapes } from '../../components/SvgIcon';
import { SwitchRow } from '../../components/SwitchRow';
import { SelectField } from '../../components/SelectField';
import { aiProviderLabels, aiProviders, recommendedModel } from '../../domain/receiptAi';
import { useI18n } from '../../i18n/I18nProvider';
import { radius, spacing } from '../../theme/tokens';
import { useSizeClass } from '../../theme/useSizeClass';
import { useSameWidth } from '../../components/SameWidth';
import { useReceiptAi } from './aiSettings';
import { useAiModels } from './useAiModels';

const pill = { borderRadius: radius.pill };
const phoneHalf = { flex: 1, minWidth: 0 };
// Label margins a little tighter than Paper's compact ones: "Dimentica la chiave" fits half of a 320 px screen.
const phoneLabel = { marginHorizontal: 6 };

// One destination and model for both tools. Keep existing selections even when a catalog changes.
export function ReceiptAiCard() {
  const { t } = useI18n();
  const { colors } = useTheme();
  const ai = useReceiptAi();
  const compact = useSizeClass() === 'compact';
  // From medium: as wide as each other (the `SameWidthGroup` of "Lista scansioni & AI"), never the whole row.
  const sameWidth = useSameWidth();
  const { enabled: scan, quick, provider, model } = ai.settings;
  const enabled = scan || !!quick;
  const granted = ai.consented || !!ai.settings.pdfConsent || !!ai.settings.textConsent
    || !!ai.settings.shareCategories || !!ai.settings.shareFunds || !!ai.settings.shareGroups;
  // The options can be hidden (user's request, 26 November); they start hidden once a service and a key are set.
  const [shown, setShown] = useState(() => provider === 'none' || ai.apiKey === '');
  const list = useAiModels(ai.settings, enabled ? ai.apiKey : '', shown);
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
  const options = aiProviders.map((value) => ({ value, label: aiProviderLabels[value] }));
  return (
    <ListGroup icon={iconShapes.flash} label={t("Intelligenza artificiale")}>
      <ToggleRow icon={iconShapes.receipt} title={t("Scansione acquisti")} subtitle={t("Leggi una foto, uno screenshot o un PDF da Nuova spesa.")}
        value={scan} onChange={(value) => { ai.change(value ? { enabled: true } : { enabled: false, consent: '', pdfConsent: '' }); if (value) setShown(true); }} />
      <RowDivider />
      <ToggleRow icon={iconShapes.flash} title={t("Inserimento rapido")} subtitle={t("Scrivi o detta più spese con la tastiera. Usa lo stesso modello della scansione.")}
        value={!!quick} onChange={(value) => { ai.change(value ? { quick: true } : { quick: false, textConsent: '', shareFunds: false, shareGroups: false }); if (value) setShown(true); }} />
      <RowDivider />
      <ActionRow icon={shown ? iconShapes.chevronUp : iconShapes.chevronDown} tone="secondary" title={shown ? t("Nascondi le impostazioni") : t("Mostra le impostazioni")}
        onPress={() => setShown((value) => !value)} arrow={false} />
      {shown && <>
      <RowDivider />
      {/* Greyed out (M3 disabled opacity) and unreachable while both features are off. Same grouped-rows language as "Info" and
          "Archiviazione e backup" (user's request, 27 November: the page looked confused). */}
      <RowBody>
      <View style={{ gap: spacing.md, opacity: enabled ? 1 : 0.38 }} aria-disabled={!enabled} {...{ inert: enabled ? undefined : true }}>
        <SelectField panel whole label={t("Servizio AI")} options={[...options, { value: 'none', label: t("Nessuno") }]} value={provider} disabled={!enabled}
          onChange={(value) => {
            const next = aiProviders.find((id) => id === value) ?? 'none';
            if (next !== provider) ai.change({ provider: next, model: '', consent: '', textConsent: '', pdfConsent: '', shareCategories: false, shareFunds: false, shareGroups: false });
          }} />
        {provider !== 'none' && <View style={{ gap: spacing.md }}>
          <TextField label={t("Chiave API")} accessibilityLabel={t("Chiave API")} value={ai.apiKey} onChangeText={ai.setApiKey}
            secureTextEntry autoComplete="off" autoCapitalize="none" autoCorrect={false} spellCheck={false} />
          <SwitchRow label={t("Ricorda la chiave API su questo dispositivo")}
            supporting={t("Con l’opzione disattivata, la chiave resta in memoria fino alla ricarica, alla chiusura o all’uscita dall’account.")}
            value={ai.remembered} disabled={!enabled || (!ai.remembered && !ai.apiKey.trim())} onChange={ai.rememberApiKey} />
          {ai.keyStorageError && <HelperText type="error" accessibilityRole="alert">
            {t("Il browser non ha aggiornato la chiave salvata. Riprova.")}
          </HelperText>}
          <SelectField panel whole label={t("Modello")} options={modelOptions} value={model} disabled={modelOptions.length === 0}
            onChange={(value) => ai.change({ model: value })} />
          {list.status === 'loading' && <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }} accessibilityRole="progressbar" aria-live="polite">
            <ActivityIndicator size={16} />
            <Text variant="bodySmall" style={{ color: colors.onSurfaceVariant }}>{t("Carico i modelli disponibili…")}</Text>
          </View>}
          {list.status === 'error' && <View style={{ gap: spacing.sm, alignItems: 'flex-start' }}>
            <HelperText type="error" accessibilityRole="alert" style={{ paddingHorizontal: 0 }}>
              {t(list.error)}</HelperText>
            <Button mode="outlined" onPress={list.retry}>{t("Riprova")}</Button>
          </View>}
          {list.status === 'ready' && <Button mode="text" onPress={list.retry}>{t("Aggiorna modelli")}</Button>}
          {provider === 'groq' && <Text variant="bodySmall">{t("Con Groq usa uno screenshot del PDF.")}</Text>}
          <Text variant="titleMedium">{t("Permessi AI")}</Text>
          <Text variant="bodySmall">{t("Autorizzi separatamente immagini, PDF e messaggi al primo invio. Puoi includere anche questi nomi.")}</Text>
          <SwitchRow label={t("Categorie")} value={!!ai.settings.shareCategories}
            onChange={(shareCategories) => ai.change({ shareCategories, consent: '', pdfConsent: '', textConsent: '' })} />
          {quick && <>
            <SwitchRow label={t("Fondi nella chat")} value={!!ai.settings.shareFunds}
              onChange={(shareFunds) => ai.change({ shareFunds, textConsent: '' })} />
            <SwitchRow label={t("Gruppi nella chat")} value={!!ai.settings.shareGroups}
              onChange={(shareGroups) => ai.change({ shareGroups, textConsent: '' })} />
          </>}
          {ai.consented && <Button mode="text" onPress={() => ai.change({ consent: '' })}>{t("Revoca immagini")}</Button>}
          {!!ai.settings.pdfConsent && <Button mode="text" onPress={() => ai.change({ pdfConsent: '' })}>{t("Revoca PDF")}</Button>}
          {!!ai.settings.textConsent && <Button mode="text" onPress={() => ai.change({ textConsent: '' })}>{t("Revoca messaggi")}</Button>}
        </View>}
      </View>
      {provider !== 'none' && (ai.apiKey !== '' || granted) && <View style={{ flexDirection: 'row', flexWrap: compact ? 'nowrap' : 'wrap', gap: spacing.sm, marginTop: spacing.sm }}>
            {ai.apiKey !== '' && <Button mode="outlined" style={[pill, compact ? phoneHalf : sameWidth.style]} onLayout={sameWidth.onLayout} labelStyle={compact && phoneLabel} compact={compact} onPress={ai.forgetApiKey}>{t("Dimentica la chiave")}</Button>}
            {granted && <Button mode="outlined" style={[pill, compact ? phoneHalf : sameWidth.style]} onLayout={sameWidth.onLayout} labelStyle={compact && phoneLabel} compact={compact} onPress={() => ai.change({ consent: '', pdfConsent: '', textConsent: '', shareCategories: false, shareFunds: false, shareGroups: false })}>{t("Revoca tutto")}</Button>}
          </View>}
      </RowBody>
      </>}
    </ListGroup>
  );
}
