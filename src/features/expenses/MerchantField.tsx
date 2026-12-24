import { useMemo } from 'react';
import { View } from 'react-native';
import { HelperText, TextInput } from 'react-native-paper';
import { leadingIcon } from '../../components/FieldIcon';
import { iconShapes } from '../../components/SvgIcon';
import { merchantPolicy, suggestMerchants, type RankedMerchant } from '../../domain/merchant';
import { clipToLength } from '../../domain/policy';
import { useI18n } from '../../i18n/I18nProvider';
import { inputOutline } from '../../theme/tokens';
import { useSuggestions } from './useSuggestions';

type Props = {
  value: string;
  // Saved merchants, best first (rankMerchants): the suggestions follow this order.
  merchants: readonly RankedMerchant[];
  error?: string;
  disabled?: boolean;
  onChange: (value: string) => void;
};

// "Esercente": free text, optional. While typing, the merchants already used that match are proposed below the field (most
// used and most recent first); picking one writes its saved name, ignoring them keeps what was typed. No catalogue, no
// confirmation: on save the text is matched to an existing merchant whatever its capitals, or becomes a new one.
// The field is a combobox over that list (useSuggestions).
export function MerchantField({ value, merchants, error, disabled, onChange }: Props) {
  const { t } = useI18n();
  const matches = useMemo(() => suggestMerchants(merchants, value), [merchants, value]);
  const suggestions = useSuggestions({ value, suggestions: matches, label: t("Esercenti già usati"), icon: iconShapes.store, disabled, onPick: onChange });
  return (
    <View>
      <TextInput outlineStyle={inputOutline} label={t("Esercente")} value={value} mode="outlined" error={Boolean(error)}
        placeholder={t("Facoltativo, es. Supermercato")} left={leadingIcon(iconShapes.store)}
        onChangeText={(text) => { onChange(clipToLength(text, merchantPolicy.maxTypedLength)); suggestions.changed(); }}
        onFocus={suggestions.focus} onBlur={suggestions.blur} onKeyPress={suggestions.onKeyPress}
        readOnly={disabled} aria-disabled={disabled} autoCapitalize="words" autoCorrect={false} autoComplete="off"
        accessibilityLabel={t("Esercente, facoltativo")} {...{ role: 'combobox', 'aria-expanded': suggestions.open }} {...suggestions.aria} />
      {error && <HelperText type="error" accessibilityRole="alert">{t(error)}</HelperText>}
      {suggestions.list}
    </View>
  );
}
