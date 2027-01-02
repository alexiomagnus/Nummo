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
  error?: boolean;
  // More rows of equal tiles, where they are many (Categoria and Fondo of Nuova spesa on wide windows).
  columns?: number;
  // Taller tiles with a larger label, for the categories of Nuova spesa on wide windows (1 January 2027, on request).
  large?: boolean;
  // Lower tiles with an icon, for the funds of Nuova spesa on wide windows (2 January 2027, on request).
  small?: boolean;
  // A last tile that opens something instead of being a choice; `chosen`: what was chosen there, shown in its label. Not a radio: the arrow
  // keys choose, and would open it in passing. `page`: it goes to another page, not to a dialog.
  action?: { label: string; name?: string; chosen: boolean; page?: boolean; onPress: () => void };
};

// A single choice among a few (Lingua, Tema, Carattere, Servizio AI…), as the connected tiles of Morphe's "Modalità tema"
// (26 November, on request, in place of the wrapping filter chips with a check): equal tiles side by side, a little apart, the
// outer corners of the row rounded and the inner ones small; the selected tile becomes a pill filled with the primary container
// and outlined in the primary. An option's icon sits above its label. Long labels wrap on two lines, never cut.
export function ChoiceChips<T extends string>({ options, value, onChange, allowDeselect, label, disabled, error, columns, large = false, small = false, action }: Props<T>) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const glass = glassOf(colors);
  const count = options.length + (action ? 1 : 0), perRow = Math.min(columns ?? count, count);
  // Large corners only at the ends of the whole group.
  const cornersOf = (index: number) => {
    const row = Math.floor(index / perRow), rows = Math.ceil(count / perRow), last = index === count - 1, end = last || index % perRow === perRow - 1;
    const size = (outer: boolean) => outer ? radius.group : radius.groupInner;
    return { borderTopLeftRadius: size(index === 0), borderTopRightRadius: size(row === 0 && end), borderBottomLeftRadius: size(row === rows - 1 && index % perRow === 0), borderBottomRightRadius: size(end && index + perRow >= count) };
  };
  const edge = error ? colors.error : glass.glassBorder;
  const chosen = options.some((option) => option.value === value);
  return (
    <View style={columns ? grid(perRow) : styles.list} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((option, index) => {
        const selected = option.value === value;
        const color = selected ? colors.onPrimaryContainer : colors.onSurface;
        const corners = selected ? { borderRadius: chipPill } : cornersOf(index);
        return (
          <StateLayerPressable key={option.value} layerColor={color} disabled={disabled} hitSlop={{ top: 2, bottom: 2 }}
            onPress={() => onChange(selected && allowDeselect ? '' : option.value)}
            accessibilityRole="radio" tabIndex={disabled ? undefined : radioTabIndex(selected, chosen, index)} aria-checked={selected} aria-disabled={disabled}
            accessibilityLabel={`${option.label}${selected ? t(", selezionata") : ''}`}
            style={[styles.chip, corners, option.icon || option.shape ? styles.withIcon : null, small && styles.small, large && styles.large, selected
              ? { backgroundColor: colors.primaryContainer, borderColor: colors.primary }
              : { backgroundColor: glass.glass, borderColor: edge }, shapeMorph]}>
            {option.shape ? <SvgIcon shape={option.shape} size={24} color={color} /> : option.icon}
            <Text variant="labelLarge" style={[styles.label, large && styles.largeLabel, { color, fontWeight: selected ? '700' : '500' }, choiceLabel]}>{option.label}</Text>
          </StateLayerPressable>
        );
      })}
      {action && <StateLayerPressable layerColor={action.chosen ? colors.onPrimaryContainer : colors.onSurface} disabled={disabled} hitSlop={{ top: 2, bottom: 2 }} onPress={action.onPress}
        accessibilityRole="button" aria-haspopup={action.page ? undefined : 'dialog'} aria-disabled={disabled} accessibilityLabel={action.name ?? action.label}
        style={[styles.chip, action.chosen ? { borderRadius: chipPill, backgroundColor: colors.primaryContainer, borderColor: colors.primary } : [cornersOf(count - 1), { backgroundColor: glass.glass, borderColor: edge }], shapeMorph]}>
        <Text variant="labelLarge" style={[styles.label, { color: action.chosen ? colors.onPrimaryContainer : colors.onSurface, fontWeight: action.chosen ? '700' : '500' }, choiceLabel]}>{action.label}</Text>
      </StateLayerPressable>}
    </View>
  );
}

// Fully round up to 80 dp of height, and near enough to the other corners for the morph to be seen (motion.ts).
const chipPill = 40;

const grid = (columns: number) => ({ display: 'grid', gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gap: groupGap }) as object;

const styles = StyleSheet.create({
  list: { flexDirection: 'row', gap: groupGap },
  chip: { flex: 1, minWidth: 0, minHeight: 48, alignItems: 'center', justifyContent: 'center', gap: spacing.xs,
    paddingHorizontal: spacing.sm, paddingVertical: spacing.sm, borderWidth: 1 },
  withIcon: { minHeight: 64 },
  small: { minHeight: 52, paddingVertical: spacing.xs, gap: 2 },
  // No taller than twice `chipPill`.
  large: { minHeight: 72 },
  largeLabel: { fontSize: 15 },
  label: { textAlign: 'center' },
});
