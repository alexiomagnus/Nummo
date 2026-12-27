import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { useAmountText } from '../../components/amountText';
import { amountInputFits } from '../../domain/expense';
import { useI18n } from '../../i18n/I18nProvider';
import { radius, spacing, stateOpacity } from '../../theme/tokens';
import { personColors } from './SplitPeople';

type Share = Readonly<{ id: string; name: string; text: string; invalid: boolean }>;

// "Importi diversi": the part of each person, typed in tiles of the colour of its icon, with a large figure (26 December, on request: bordered rows looked
// like the table of the debts above them). Two in a row on phones.
export function ShareTiles({ shares, disabled, onChange }: { shares: readonly Share[]; disabled: boolean; onChange: (id: string, text: string) => void }) {
  return <View style={styles.tiles}>{shares.map((share, index) => <ShareTile key={share.id} {...share} index={index} disabled={disabled} onChange={(text) => onChange(share.id, text)} />)}</View>;
}

function ShareTile({ index, name, text, invalid, disabled, onChange }: Share & { index: number; disabled: boolean; onChange: (text: string) => void }) {
  const { t, typedAmount, currencyDecimals } = useI18n();
  const { colors, fonts } = useTheme();
  const [fill, ink] = personColors(colors, index);
  const [focused, setFocused] = useState(false);
  const change = useAmountText(text, (next) => { if (amountInputFits(next)) onChange(next); });
  return <View style={[styles.tile, { backgroundColor: fill, borderColor: invalid ? colors.error : focused ? colors.primary : fill }, disabled && { opacity: stateOpacity.disabled }]}>
    <Text variant="labelLarge" numberOfLines={1} style={[styles.name, { color: ink }]}>{name}</Text>
      <TextInput value={text} onChangeText={change} inputMode={currencyDecimals === 0 ? 'numeric' : 'decimal'} autoComplete="off" readOnly={disabled} aria-disabled={disabled} aria-invalid={invalid}
        accessibilityLabel={t("Quota di {p0}", { p0: name })} placeholder={typedAmount(0)} placeholderTextColor={ink}
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        style={[styles.figure, styles.input, { fontFamily: fonts.bodyLarge.fontFamily, color: ink, caretColor: colors.primary } as object]} />
  </View>;
}

const styles = StyleSheet.create({
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  tile: { flexGrow: 1, flexShrink: 1, flexBasis: 124, minWidth: 0, borderWidth: 2, borderRadius: radius.group, overflow: 'hidden' },
  name: { textAlign: 'center', paddingTop: spacing.md, paddingHorizontal: spacing.md },
  // No currency sign: the amount above and the table already say it.
  figure: { fontSize: 22, lineHeight: 28, fontWeight: '700', fontVariant: ['tabular-nums'] },
  // The whole lower part of the tile is the field.
  input: { width: '100%', minHeight: 48, paddingBottom: spacing.xs, paddingHorizontal: spacing.md, borderWidth: 0, textAlign: 'center', outlineStyle: 'none' } as object,
});
