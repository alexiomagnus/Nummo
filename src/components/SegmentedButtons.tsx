import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { choiceLabel, shapeMorph } from '../theme/motion';
import { glassOf } from '../theme/theme';
import { groupGap, radius, spacing } from '../theme/tokens';
import { radioTabIndex } from './controlKeys';
import { StateLayerPressable } from './StateLayerPressable';
import { SvgIcon } from './SvgIcon';
import { useHaptics } from './Haptics';

// `label` is the short visible text; `accessibilityLabel` the full name when the short one is abbreviated.
export type Segment<T extends string> = { value: T; label: string; accessibilityLabel?: string; icon?: string };
type Props<T extends string> = {
  options: readonly Segment<T>[];
  value: T | '';
  onChange: (value: T) => void;
  label: string;
  error?: boolean;
  disabled?: boolean;
  // A tap vibration when the choice changes. Off by default.
  haptic?: boolean;
  // One tile per row, in a narrow column.
  vertical?: boolean;
};

// Horizontal padding, from the comfortable measure to the narrowest that still looks balanced.
const iconSize = 18;
const paddings = [spacing.md, spacing.sm, spacing.xs] as const;

// Material 3 Expressive connected button group, as in Morphe (26 November, on request, in place of the joined segmented
// button with a check): one row of separate outlined tiles a little apart, the outer ends of the group rounded, the corners
// between tiles small; the selected tile turns into a pill, filled with the primary container and outlined in the primary, its
// label bold. The shape and the fill mark the selection (no check). Always one line, 44 dp: labels never wrap; when one does not
// fit, the whole group narrows its padding (the same for every tile, so a new selection never moves the labels), then the tiles
// stop being equal.
export function SegmentedButtons<T extends string>({ options, value, onChange, label, error, disabled, haptic = false, vertical = false }: Props<T>) {
  const { colors } = useTheme();
  const glass = glassOf(colors);
  const vibrate = useHaptics();
  const [widths, setWidths] = useState<Readonly<Record<string, { segment?: number; text?: number }>>>({});
  const measure = (key: string, part: 'segment' | 'text', width: number) =>
    setWidths((previous) => (previous[key]?.[part] === width ? previous : { ...previous, [key]: { ...previous[key], [part]: width } }));
  // An equal part of the row, from the sum of the tiles: it stays the same when they are not equal (below), so the choice is stable.
  const known = options.every((option) => widths[option.value]?.segment !== undefined);
  const equal = known ? options.reduce((sum, option) => sum + widths[option.value]!.segment!, 0) / options.length : undefined;
  // Every label fits at a padding (null while not yet measured counts as fitting).
  const fitsAt = (padding: number) => options.every((option) => {
    const text = widths[option.value]?.text;
    return equal === undefined || text === undefined || equal - padding * 2 - 2 >= text;
  });
  const fitting = paddings.find(fitsAt);
  const padding = fitting ?? paddings[paddings.length - 1]!;
  // Not even at the narrowest (three views of Uscite at 320 dp): each tile starts from the width of its label and they share the rest.
  const basis = (key: string) => (fitting === undefined ? { flexBasis: (widths[key]?.text ?? 0) + padding * 2 + 2 } : undefined);
  const last = options.length - 1;
  const chosen = options.some((option) => option.value === value);
  return (
    <View style={vertical ? styles.column : styles.row} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((option, index) => {
        const selected = option.value === value;
        const color = selected ? colors.onPrimaryContainer : colors.onSurface;
        const corners = selected ? { borderRadius: radius.group } : {
          borderTopLeftRadius: index === 0 ? radius.group : radius.groupInner, borderBottomLeftRadius: index === (vertical ? last : 0) ? radius.group : radius.groupInner,
          borderTopRightRadius: index === (vertical ? 0 : last) ? radius.group : radius.groupInner, borderBottomRightRadius: index === last ? radius.group : radius.groupInner,
        };
        return (
          <StateLayerPressable key={option.value} disabled={disabled} layerColor={color} onPress={() => { if (haptic && option.value !== value) vibrate(); onChange(option.value); }}
            accessibilityRole="radio" tabIndex={disabled ? undefined : radioTabIndex(selected, chosen, index)} aria-checked={selected} aria-disabled={disabled} accessibilityLabel={option.accessibilityLabel ?? option.label}
            onLayout={(event) => measure(option.value, 'segment', event.nativeEvent.layout.width)}
            style={[styles.segment, vertical && styles.segmentRow, corners, { paddingHorizontal: padding }, !vertical && basis(option.value),
              selected ? { backgroundColor: colors.primaryContainer, borderColor: colors.primary }
                : { backgroundColor: glass.glass, borderColor: error ? colors.error : glass.glassBorder }, shapeMorph]}>
            {option.icon && <SvgIcon shape={option.icon} size={iconSize} color={color} />}
            <Text variant="labelLarge" numberOfLines={1} style={[styles.label, { color, fontWeight: selected ? '700' : '500' }, choiceLabel]}>{option.label}</Text>
            {/* Natural width of the label (bold, the widest state), out of the layout and invisible; +2 because onLayout rounds. */}
            <View aria-hidden style={styles.clip} pointerEvents="none">
              <Text variant="labelLarge" style={[styles.clone, { fontWeight: '700' }]}
                onLayout={(event) => measure(option.value, 'text', Math.ceil(event.nativeEvent.layout.width) + 2 + (option.icon ? iconSize + spacing.sm : 0))}>{option.label}</Text>
            </View>
          </StateLayerPressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: groupGap, minHeight: 44 },
  column: { gap: groupGap },
  segmentRow: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', minHeight: 44 },
  segment: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm,
    paddingVertical: spacing.sm, borderWidth: 1 },
  label: { flexShrink: 1, minWidth: 0, textAlign: 'center' },
  clip: { position: 'absolute', width: 0, height: 0, overflow: 'hidden', opacity: 0 },
  clone: { position: 'absolute', whiteSpace: 'nowrap' } as object,
});
