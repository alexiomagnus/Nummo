import { useLayoutEffect, useState, type RefObject } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { SvgIcon } from '../../components/SvgIcon';
import { paletteColor } from '../../theme/chartPalette';
import { radius, spacing } from '../../theme/tokens';

// The height left for `frame` in a page that must not scroll (24 December, on request): the page's scroller less everything
// else. null until measured.
export function useGameRoom(frame: RefObject<HTMLDivElement | null>): number | null {
  const [room, setRoom] = useState<number | null>(null);
  useLayoutEffect(() => {
    const node = frame.current;
    const page = node?.closest<HTMLElement>('[data-game-page]');
    const scroller = node?.closest<HTMLElement>('[data-page-scroll]');
    const content = scroller?.firstElementChild;
    if (!node || !page || !scroller || !content) { setRoom(null); return undefined; }
    const update = () => {
      const { paddingTop, paddingBottom } = getComputedStyle(content);
      setRoom(scroller.clientHeight - parseFloat(paddingTop) - parseFloat(paddingBottom) - (page.offsetHeight - node.offsetHeight));
    };
    update();
    const observer = new ResizeObserver(update);
    // The page and its padding too: the navigation leaves after the first measure, and the system bar of a phone can change.
    [scroller, content, page].forEach((part) => observer.observe(part));
    return () => observer.disconnect();
  }, [frame]);
  return room;
}

// Chart colours of the numbers 1–8 of Campo minato, distinct between neighbours in both themes (darkened on the light one, to read as text).
const numberSlots = [0, 2, 1, 6, 4, 8, 3, 7];
export const numberColors = (dark: boolean) => numberSlots.map((slot) => dark ? paletteColor(slot, dark) : `color-mix(in srgb, ${paletteColor(slot, dark)} 62%, black)`);

export function Figure({ icon, value, label }: { icon: string; value: string; label: string }) {
  const { colors } = useTheme();
  return (
    <View role="group" aria-label={label} style={[styles.figure, { backgroundColor: colors.secondaryContainer }]}>
      <SvgIcon shape={icon} size={18} color={colors.onSecondaryContainer} />
      <Text variant="titleSmall" style={[gameStyles.number, { color: colors.onSecondaryContainer }]}>{value}</Text>
    </View>
  );
}

export const gameStyles = StyleSheet.create({
  root: { gap: spacing.lg },
  card: { borderRadius: radius.group, padding: spacing.lg, gap: spacing.lg, width: '100%', alignSelf: 'center' },
  // Phones: tighter, and clear of the system bar below (24 December, on request).
  cardCompact: { gap: spacing.md, marginBottom: spacing.sm },
  // Two lines of the hint fit: the field never moves when the message changes.
  status: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, minHeight: 48 },
  number: { fontWeight: '700', fontVariant: ['tabular-nums'] },
  message: { textAlign: 'center', flex: 1, minWidth: 0 },
  again: { alignSelf: 'center' },
  levels: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  levelChoice: { flexGrow: 1, flexShrink: 1, flexBasis: 190, minWidth: 0 },
});
const styles = StyleSheet.create({
  figure: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs + 2, height: 36, minWidth: 68, paddingHorizontal: spacing.md, borderRadius: radius.pill },
});
