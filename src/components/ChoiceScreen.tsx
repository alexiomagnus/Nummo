import { useI18n } from '../i18n/I18nProvider';
import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { Portal } from './Portal';
import { searchKey } from '../domain/history';
import { groupGap, spacing } from '../theme/tokens';
import { ScreenLayer } from './ScreenLayer';
import { StateLayerPressable } from './StateLayerPressable';
import { SvgIcon, iconShapes } from './SvgIcon';
import { SearchField } from './TextField';

export type Choice<T extends string> = { value: T; label: string; icon?: ReactNode; trailing?: ReactNode; spoken?: string; keywords?: string };

// A single choice on a screen of its own (user's requests, 24 November: Categoria and Fondo, then the filters of Spese and Analisi,
// "un pannello a parte per coprire tutta la card" instead of a menu under the field). On phones a panel with three positions that
// opens in peek (ScreenLayer `detents` `panel`, `opensHalf`); from medium a screen over the content panel with Back, like the date
// picker. The rows are the grouped glass cards of the app (26 November, on request, after Morphe: each a card, 3 apart, the outer
// corners of the list large); the chosen one is filled with the primary container, outlined in the primary and checked; a tap
// chooses and closes.
// Choice panels open in peek, as tall as their rows, half the screen at least (28 November, on request: "tutti uguali"), except those with `whole`
// (28 November, later, on request: Animazione dello sfondo, Categoria of Nuova spesa and Modello open to the full height). `trailing`: something before the check (the badge of a synced group), `spoken` the same in words.
// `search`: name of a search field above a long list (the currencies, the countries and, since 2 January 2027 on request, every choice of a category or a fund); `keywords`: other words that find a choice.
export function ChoiceScreen<T extends string>({ label, options, value, selectedSuffix, onChoose, onClose, whole = false, search }: {
  label: string; options: readonly Choice<T>[]; value: T | ''; selectedSuffix: string;
  onChoose: (value: T) => void; onClose: () => void; whole?: boolean; search?: string;
}) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const [query, setQuery] = useState('');
  const key = searchKey(query);
  const shown = key ? options.filter((option) => searchKey(`${option.label} ${option.keywords ?? ''}`).includes(key)) : options;
  return <Portal><ScreenLayer label={label} title={label} backLabel={t("Indietro")} onBack={onClose} onEscape={onClose} detents="panel" opensHalf={!whole} fitPeek={whole ? false : 'shrink'}>
    {search && <SearchField label={search} value={query} onChange={setQuery} />}
    {shown.length === 0 && <Text variant="bodyLarge" role="status" style={{ color: colors.onSurfaceVariant }}>{t("Nessun risultato.")}</Text>}
    <View role="menu" aria-label={label} {...{ dataSet: { glassGroup: 'true' } }} style={styles.list}>
      {shown.map((option) => {
        const selected = option.value === value;
        return (
          <StateLayerPressable key={option.value} layerColor={colors.onSurface} accessibilityRole="menuitem"
            style={[styles.item, selected && { backgroundColor: colors.primaryContainer, borderColor: colors.primary }]}
            onPress={() => { onClose(); onChoose(option.value); }} accessibilityLabel={`${option.label}${option.spoken ? `, ${option.spoken}` : ''}${selected ? selectedSuffix : ''}`}>
            {option.icon && <View style={styles.icon}>{option.icon}</View>}
            <Text variant="bodyLarge" numberOfLines={2} style={[styles.label, selected && { color: colors.onPrimaryContainer, fontWeight: '600' }]}>{option.label}</Text>
            {option.trailing}
            <View style={styles.check}>{selected && <SvgIcon shape={iconShapes.check} size={20} color={colors.onPrimaryContainer} />}</View>
          </StateLayerPressable>
        );
      })}
    </View>
  </ScreenLayer></Portal>;
}

const styles = StyleSheet.create({
  list: { gap: groupGap },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 56, paddingHorizontal: spacing.lg },
  icon: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  label: { flex: 1, minWidth: 0 },
  check: { width: 20, height: 20 },
});
