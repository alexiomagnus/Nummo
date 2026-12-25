import { useI18n } from '../i18n/I18nProvider';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { choiceLabel, shapeMorph } from '../theme/motion';
import { glassOf } from '../theme/theme';
import { groupGap, radius, spacing } from '../theme/tokens';
import { radioTabIndex } from './controlKeys';
import { StateLayerPressable } from './StateLayerPressable';
import { SvgIcon } from './SvgIcon';

// `shape` (an `iconShapes` path) is drawn in the tile's own ink; `icon` is any node, drawn as given.
export type Choice<T extends string> = { value: T; label: string; icon?: ReactNode; shape?: string };
type Props<T extends string> = {
  options: readonly Choice<T>[];
  value: T | '';
  onChange: (value: T | '') => void;
  // Optional choices (e.g. category) can be cleared by tapping the selected chip again.
  allowDeselect?: boolean;
  label?: string;
  disabled?: boolean;
};

// A single choice among a few (Lingua, Tema, Carattere, Servizio AI…), as the connected tiles of Morphe's "Modalità tema"
// (26 November, on request, in place of the wrapping filter chips with a check): equal tiles side by side, a little apart, the
// outer corners of the row rounded and the inner ones small; the selected tile becomes a pill filled with the primary container
// and outlined in the primary. An option's icon sits above its label. Long labels wrap on two lines, never cut.
export function ChoiceChips<T extends string>({ options, value, onChange, allowDeselect, label, disabled }: Props<T>) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const glass = glassOf(colors);
  const last = options.length - 1;
  const chosen = options.some((option) => option.value === value);
  return (
    <View style={styles.list} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((option, index) => {
        const selected = option.value === value;
        const color = selected ? colors.onPrimaryContainer : colors.onSurface;
        const corners = selected ? { borderRadius: chipPill } : {
          borderTopLeftRadius: index === 0 ? radius.group : radius.groupInner, borderBottomLeftRadius: index === 0 ? radius.group : radius.groupInner,
          borderTopRightRadius: index === last ? radius.group : radius.groupInner, borderBottomRightRadius: index === last ? radius.group : radius.groupInner,
        };
        return (
          <StateLayerPressable key={option.value} layerColor={color} disabled={disabled} hitSlop={{ top: 2, bottom: 2 }}
            onPress={() => onChange(selected && allowDeselect ? '' : option.value)}
            accessibilityRole="radio" tabIndex={disabled ? undefined : radioTabIndex(selected, chosen, index)} aria-checked={selected} aria-disabled={disabled}
            accessibilityLabel={`${option.label}${selected ? t(", selezionata") : ''}`}
            style={[styles.chip, corners, option.icon || option.shape ? styles.withIcon : null, selected
              ? { backgroundColor: colors.primaryContainer, borderColor: colors.primary }
              : { backgroundColor: glass.glass, borderColor: glass.glassBorder }, shapeMorph]}>
            {option.shape ? <SvgIcon shape={option.shape} size={24} color={color} /> : option.icon}
            <Text variant="labelLarge" style={[styles.label, { color, fontWeight: selected ? '700' : '500' }, choiceLabel]}>{option.label}</Text>
          </StateLayerPressable>
        );
      })}
    </View>
  );
}

// Fully round up to 80 dp of height, and near enough to the other corners for the morph to be seen (motion.ts).
const chipPill = 40;

const styles = StyleSheet.create({
  list: { flexDirection: 'row', gap: groupGap },
  chip: { flex: 1, minWidth: 0, minHeight: 48, alignItems: 'center', justifyContent: 'center', gap: spacing.xs,
    paddingHorizontal: spacing.sm, paddingVertical: spacing.sm, borderWidth: 1 },
  withIcon: { minHeight: 64 },
  label: { textAlign: 'center' },
});
