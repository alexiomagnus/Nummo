import { View, type StyleProp, type ViewStyle } from 'react-native';
import { TextInput } from 'react-native-paper';
import { useI18n } from '../i18n/I18nProvider';
import { inputOutline } from '../theme/tokens';
import { leadingIcon } from './FieldIcon';
import { useFittingText } from './fittingText';
import { SvgIcon, iconShapes } from './SvgIcon';

// Paper's outlined field: the leading icon with its gap on the left, the padding on the right.
const labelInset = 56 + 16;

// "Cerca per nome" beside "Filtri" (Spese and Abbonamenti): the visible label shortens to "Cerca" where the full one would be cut.
export function SearchField({ value, onChange, style }: { value: string; onChange: (value: string) => void; style?: StyleProp<ViewStyle> }) {
  const { t } = useI18n();
  const label = useFittingText([t("Cerca per nome"), t("Cerca")], { variant: 'bodyLarge', inset: labelInset });
  return <View style={style} onLayout={label.onLayout}>
    {label.probes}
    <TextInput outlineStyle={inputOutline} label={label.text} accessibilityLabel={t("Cerca per nome")} mode="outlined" value={value}
      onChangeText={onChange} autoCorrect={false} left={leadingIcon(iconShapes.search)}
      right={value ? <TextInput.Icon accessibilityLabel={t("Cancella ricerca")} onPress={() => onChange('')}
        icon={({ size, color }) => <SvgIcon shape={iconShapes.close} size={size} color={color} />} /> : undefined} />
  </View>;
}
