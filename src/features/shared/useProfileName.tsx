import { useState } from 'react';
import { View } from 'react-native';
import { HelperText, Text } from 'react-native-paper';
import { TextField } from '../../components/TextField';
import { normalizeCategoryName } from '../../domain/category';
import { clipToLength } from '../../domain/policy';
import { sharedNameError, sharedPolicy } from '../../domain/sharedExpense';
import { useI18n } from '../../i18n/I18nProvider';

// The name the others will see: the one of the profile, asked for only while that is empty and then kept there.
export function useProfileName(profile: string, save: (name: string) => void) {
  const { t } = useI18n();
  const saved = normalizeCategoryName(profile);
  const [typed, type] = useState('');
  // What is typed keeps the field in place once the profile is saved.
  const ask = saved === '' || typed !== '';
  const [error, setError] = useState<string | null>(null);
  const field = ask ? <View>
    <TextField label={t("Il tuo nome")} value={typed} error={Boolean(error)} onChangeText={(value) => { type(clipToLength(value, sharedPolicy.maxNameLength)); setError(null); }} />
    <HelperText type={error ? 'error' : 'info'} accessibilityRole={error ? 'alert' : undefined}>{error ? t(error) : t("Lo vedranno gli altri membri, con l’immagine del tuo profilo. Li cambi dalle Impostazioni.")}</HelperText>
  </View> : <Text>{t("Gli altri ti vedranno come {p0}, con l’immagine del tuo profilo.", { p0: saved })}</Text>;
  // Null: something to correct, shown under the field.
  const confirm = (): string | null => {
    const name = ask ? normalizeCategoryName(typed) : saved;
    const problem = sharedNameError(name);
    setError(problem);
    if (problem) return null;
    if (ask) save(name);
    return name;
  };
  return { field, confirm, dirty: typed !== '' };
}
