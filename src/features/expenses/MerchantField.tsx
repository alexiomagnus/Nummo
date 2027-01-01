import { useMemo } from 'react';
import { iconShapes } from '../../components/SvgIcon';
import { merchantPolicy, suggestMerchants, type RankedMerchant } from '../../domain/merchant';
import { clipToLength } from '../../domain/policy';
import { useI18n } from '../../i18n/I18nProvider';
import { SuggestField } from './SuggestField';

type Props = {
  value: string;
  // Saved merchants, best first (rankMerchants): the suggestions follow this order.
  merchants: readonly RankedMerchant[];
  error?: string;
  disabled?: boolean;
  large?: boolean;
  onChange: (value: string) => void;
};

// "Esercente": free text, optional. While typing, the merchants already used that match are proposed below the field (most
// used and most recent first); picking one writes its saved name, ignoring them keeps what was typed. No catalogue, no
// confirmation: on save the text is matched to an existing merchant whatever its capitals, or becomes a new one.
export function MerchantField({ value, merchants, error, disabled, large, onChange }: Props) {
  const { t } = useI18n();
  const matches = useMemo(() => suggestMerchants(merchants, value), [merchants, value]);
  return <SuggestField label={t("Esercente")} accessibilityLabel={t("Esercente, facoltativo")} value={value} error={error} disabled={disabled} large={large}
    suggestions={matches} suggestionsLabel={t("Esercenti già usati")} suggestionsIcon={iconShapes.store} autoCapitalize="words" autoCorrect={false}
    onChange={(text) => onChange(clipToLength(text, merchantPolicy.maxTypedLength))} />;
}
