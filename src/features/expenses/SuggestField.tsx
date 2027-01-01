import { View } from 'react-native';
import { HelperText } from 'react-native-paper';
import { TextField } from '../../components/TextField';
import { useI18n } from '../../i18n/I18nProvider';
import { useSuggestions, type Suggestion } from './useSuggestions';

// A text of an expense (Descrizione, Esercente) with the names already used proposed under it: a combobox over that list (useSuggestions).
// `lines`, `max` and `large`: see TextField.
export function SuggestField({ value, error, suggestions: matches, suggestionsLabel, suggestionsIcon, disabled, onChange, onBlur, ...input }: {
  label: string; accessibilityLabel: string; value: string; error?: string; disabled?: boolean; lines?: number; max?: number; large?: boolean;
  suggestions: readonly Suggestion[]; suggestionsLabel: string; suggestionsIcon: string; autoCapitalize?: 'words'; autoCorrect?: boolean;
  onChange: (value: string) => void; onBlur?: () => void;
}) {
  const { t } = useI18n();
  const suggestions = useSuggestions({ value, suggestions: matches, label: suggestionsLabel, icon: suggestionsIcon, disabled, onPick: onChange });
  return (
    <View>
      <TextField {...input} value={value} error={Boolean(error)} disabled={disabled} onChangeText={(text) => { onChange(text); suggestions.changed(); }}
        onFocus={suggestions.focus} onBlur={() => { suggestions.blur(); onBlur?.(); }} onKeyPress={suggestions.onKeyPress}
        {...{ role: 'combobox', 'aria-expanded': suggestions.open }} {...suggestions.aria} />
      {error && <HelperText type="error" accessibilityRole="alert">{t(error)}</HelperText>}
      {suggestions.list}
    </View>
  );
}
