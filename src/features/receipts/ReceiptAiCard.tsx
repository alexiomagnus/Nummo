import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { ActivityIndicator, HelperText, Text, useTheme } from 'react-native-paper';
import { TextField } from '../../components/TextField';
import { Button } from '../../components/Button';
import { ActionRow, ListGroup, RowBody, RowDivider, ToggleRow } from '../../components/ActionList';
import { iconShapes } from '../../components/SvgIcon';
import { SwitchRow } from '../../components/SwitchRow';
import { ChoiceChips } from '../../components/ChoiceChips';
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

// Section of the receipt scan in "Lista scansioni" (in Settings until 26 November, moved on request), AI only (local OCR and the OpenAI-compatible API removed on 21 November, on
// request). Off by default: until the switch is on, "Scansiona acquisto" is not in the new-expense form and the options
// below are greyed out and unreachable (`inert`), with no request to the provider. The key is remembered only when chosen. The model is only chosen from the provider's list (user's choice of
// 17 November: nothing typed by hand); a model saved earlier stays among the options.
export function ReceiptAiCard() {
  const { t } = useI18n();
  const { colors } = useTheme();
  const ai = useReceiptAi();
  const compact = useSizeClass() === 'compact';
  // From medium: as wide as each other (the `SameWidthGroup` of "Lista scansioni"), never the whole row.
  const sameWidth = useSameWidth();
  const { enabled, provider, model } = ai.settings;
  // The options can be hidden (user's request, 26 November); they start hidden once a service and a key are set.
  const [shown, setShown] = useState(() => provider === 'none' || ai.apiKey === '');
  const list = useAiModels(ai.settings, enabled ? ai.apiKey : '');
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
    <ListGroup icon={iconShapes.flash} label={t("Analisi acquisti con AI")}>
      <ToggleRow icon={iconShapes.receipt} title={t("Scansione acquisti")} subtitle={t("Serve la chiave API di un servizio AI (Anthropic, OpenAI o Google): inseriscila qui sotto. In Nuova spesa compare il pulsante Scansiona acquisto.")}
        value={enabled} onChange={(value) => { ai.change({ enabled: value }); if (value) setShown(true); }} />
      <RowDivider />
      <ActionRow icon={shown ? iconShapes.chevronUp : iconShapes.chevronDown} tone="secondary" title={shown ? t("Nascondi le impostazioni") : t("Mostra le impostazioni")}
        onPress={() => setShown((value) => !value)} arrow={false} />
      {shown && <>
      <RowDivider />
      {/* Greyed out (M3 disabled opacity) and unreachable while the scan is off. Same grouped-rows language as "Info" and
          "Archiviazione e backup" (user's request, 27 November: the page looked confused). */}
      <RowBody>
      <View style={{ gap: spacing.md, opacity: enabled ? 1 : 0.38 }} aria-disabled={!enabled} {...{ inert: enabled ? undefined : true }}>
        {/* A tap on the chosen service clears it (user's request, 26 December); its key stays saved for when it is chosen again. */}
        <ChoiceChips label={t("Servizio AI")} options={options} value={provider === 'none' ? '' : provider} disabled={!enabled} allowDeselect
          onChange={(value) => { const next = value || 'none'; if (next !== provider) ai.change({ provider: next, model: '' }); }} />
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
          {/* No hint under an empty Modello (user's request, 17 November): the empty field says it already.
              A little more room after the fields (user's request, 17 November): the actions do not read as part of Modello. */}
          {/* Phones: the two actions share the whole row in equal halves (one alone takes it all; user's request, 22 November). */}
          {(ai.apiKey !== '' || ai.consented) && <View style={{ flexDirection: 'row', flexWrap: compact ? 'nowrap' : 'wrap', gap: spacing.sm, marginTop: spacing.sm }}>
            {ai.apiKey !== '' && <Button mode="outlined" style={[pill, compact ? phoneHalf : sameWidth.style]} onLayout={sameWidth.onLayout} labelStyle={compact && phoneLabel} compact={compact} onPress={ai.forgetApiKey}>{t("Dimentica la chiave")}</Button>}
            {ai.consented && <Button mode="outlined" style={[pill, compact ? phoneHalf : sameWidth.style]} onLayout={sameWidth.onLayout} labelStyle={compact && phoneLabel} compact={compact} onPress={() => ai.change({ consent: '' })}>{t("Revoca il consenso")}</Button>}
          </View>}
        </View>}
      </View>
      </RowBody>
      </>}
    </ListGroup>
  );
}
