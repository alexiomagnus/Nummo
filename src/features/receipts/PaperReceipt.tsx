import { Pressable, StyleSheet, View, type PressableStateCallbackType } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { IconTile } from '../../components/ListRow';
import type { CategoryIcon } from '../../domain/category';
import { layerTransition } from '../../theme/motion';
import { radius, spacing, stateOpacity } from '../../theme/tokens';

type Props = { icon: CategoryIcon | null; date: string; title: string; products: string; totalLabel: string;
  // null: the total was not read, `totalLabel` says so alone.
  total: string | null; label: string; onPress: () => void };

// One scan as a small paper receipt with a torn lower edge (26 December, on request, chosen among six drawings). The whole card is one
// button. The paper is a layer of its own, cut by a mask together with the hover and pressed tint: the focus ring stays whole.
export function PaperReceipt({ icon, date, title, products, totalLabel, total, label, onPress }: Props) {
  const { colors } = useTheme();
  const muted = { color: colors.onSurfaceVariant };
  return (
    <View role="listitem" style={styles.cell}>
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} aria-haspopup="dialog" {...{ dataSet: { focusRing: 'control' } }} style={styles.press}>
        {(raw) => {
          const state = raw as PressableStateCallbackType & { hovered?: boolean };
          return <>
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.paper, { backgroundColor: colors.elevation.level3 }]}>
              <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.onSurface, opacity: state.pressed ? stateOpacity.pressed : state.hovered ? stateOpacity.hover : 0 }, layerTransition]} />
            </View>
            <View style={styles.head}>
              <View style={styles.icon}><IconTile icon={icon} /></View>
              <Text variant="bodySmall" style={[styles.date, muted]}>{date}</Text>
            </View>
            <View style={styles.body}>
              <Text variant="bodyLarge" numberOfLines={2} style={styles.wrap}>{title}</Text>
              <Text variant="bodySmall" style={muted}>{products}</Text>
            </View>
            <View style={[styles.total, { borderTopColor: colors.outlineVariant }]}>
              <Text variant="bodySmall" style={muted}>{totalLabel}</Text>
              {total !== null && <Text variant="bodyLarge" style={styles.amount}>{total}</Text>}
            </View>
          </>;
        }}
      </Pressable>
    </View>
  );
}

// Whole teeth across the width (`round`), 7 deep; the sheet above overlaps them by half a pixel, so no seam shows.
export const paperTooth = 7;
export const tornPaper = {
  maskImage: 'linear-gradient(black, black), conic-gradient(from -45deg at bottom, black 90deg, transparent 0)',
  maskSize: `100% calc(100% - ${paperTooth - 0.5}px), ${paperTooth * 2}px ${paperTooth}px`,
  maskPosition: 'top, bottom',
  maskRepeat: 'no-repeat, round no-repeat',
};

const styles = StyleSheet.create({
  cell: { minWidth: 0 },
  press: { flexGrow: 1, borderRadius: radius.card, paddingHorizontal: spacing.md + 2, paddingTop: spacing.md, paddingBottom: spacing.md + paperTooth },
  paper: { borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card, overflow: 'hidden', ...tornPaper } as object,
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  // The drawing, not its tile, lines up with the texts.
  icon: { marginLeft: -6 },
  date: { flexShrink: 1, textAlign: 'right' },
  // Takes the spare height: the totals of a row line up.
  body: { flexGrow: 1, marginTop: spacing.xs },
  wrap: { overflowWrap: 'anywhere' } as object,
  total: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: spacing.sm, minHeight: 34,
    marginTop: spacing.md, paddingTop: spacing.sm, borderTopWidth: 2, borderStyle: 'dashed' },
  amount: { fontWeight: '600', fontVariant: ['tabular-nums'] },
});
