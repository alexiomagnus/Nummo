import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { SvgIcon } from '../../components/SvgIcon';
import { paletteColor } from '../../theme/chartPalette';
import { glassSurface } from '../../theme/theme';
import { radius, spacing } from '../../theme/tokens';

// The height left for `frame` in a page that must not scroll (24 December, on request): the page's scroller less everything
// else. null until measured. `stage`: the desktop layout in use, where `frame` is another element.
export function useGameRoom(frame: RefObject<HTMLDivElement | null>, stage: Stage | null): number | null {
  const [room, setRoom] = useState<number | null>(null);
  const large = stage !== null;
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
  }, [frame, large]);
  return room;
}

// The desktop layouts of the three easter eggs (31 December, on request): the room from `node` to the bottom of the page, by the whole
// width of the page, or null where it is too small for them (phones, tablets, Nuova spesa open beside on a small window).
export type Stage = Readonly<{ width: number; height: number }>;
const minStage: Stage = { width: 860, height: 470 };
// Once in use it stays down to here: beside Nuova spesa the field only gets smaller, without changing layout under the eyes.
const keptWidth = 640;
// While Nuova spesa slides in or out the page changes width at every frame: the fields follow it in CSS (fieldBox), without renders, and the
// new width counts only once it is still. The layout and the cells then change, if they must, in a fade.
export const widthSettled = 140;
export function useGameStage(ref: RefObject<HTMLDivElement | null>): Stage | null {
  const [stage, setStage] = useState<Stage | null>(null);
  const large = stage !== null;
  const shown = useRef(large);
  const ready = useRef(false);
  useLayoutEffect(() => {
    const node = ref.current;
    const page = node?.closest<HTMLElement>('[data-game-page]');
    const scroller = node?.closest<HTMLElement>('[data-page-scroll]');
    const content = scroller?.firstElementChild;
    if (!node || !page || !scroller || !content) return undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let width = page.clientWidth;
    const measure = () => {
      const { paddingTop, paddingBottom } = getComputedStyle(content);
      const above = node.getBoundingClientRect().top - page.getBoundingClientRect().top;
      const height = Math.floor(scroller.clientHeight - parseFloat(paddingTop) - parseFloat(paddingBottom) - above);
      setStage((now) => (width < (now ? keptWidth : minStage.width) || height < minStage.height ? null
        : now?.width === width && now.height === height ? now : { width, height }));
    };
    measure();
    const observer = new ResizeObserver(() => {
      clearTimeout(timer);
      if (page.clientWidth !== width) timer = setTimeout(() => { width = page.clientWidth; measure(); }, widthSettled);
      measure();
    });
    [scroller, content, page].forEach((part) => observer.observe(part));
    // From here on a change of layout is seen.
    const seen = requestAnimationFrame(() => { ready.current = true; });
    return () => { clearTimeout(timer); cancelAnimationFrame(seen); observer.disconnect(); };
  }, [ref]);
  useLayoutEffect(() => {
    if (shown.current === large) return;
    shown.current = large;
    if (ready.current) appear(ref.current);
  }, [large, ref]);
  return stage;
}
export function appear(node: Element | null | undefined) {
  if (node && !matchMedia('(prefers-reduced-motion: reduce)').matches) node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: 'ease-out' });
}

// The room of the field beside that column: what is in it takes its size from this box in CSS (cqw, cqh).
export const fieldBox = { containerType: 'size', flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' } as const;

// The box measured by useGameStage: a column, for the card in the middle of the smaller layouts.
export const placeStyle = { display: 'flex', flexDirection: 'column' } as const;

// The column of figures and controls on the left of a game, and what it leaves to the field.
const sideColumn = 264, sideGap = spacing.xl;
export const fieldRoom = ({ width, height }: Stage): Stage => ({ width: width - sideColumn - sideGap, height });
export function GameSide({ children, action }: { children: ReactNode; action: ReactNode }) {
  const { colors } = useTheme();
  return <View style={[styles.side, glassSurface(colors)]}>
    <View style={styles.sideTop}>{children}</View>
    {action}
  </View>;
}

// A figure of that column. `label` says it whole to a screen reader.
export function BigFigure({ value, name, label }: { value: string; name: string; label: string }) {
  const { colors } = useTheme();
  return (
    <View role="group" aria-label={label} style={[styles.bigFigure, { backgroundColor: colors.secondaryContainer }]}>
      <Text variant="headlineMedium" style={[gameStyles.number, { color: colors.onSecondaryContainer }]}>{value}</Text>
      <Text variant="bodySmall" style={{ color: colors.onSecondaryContainer, textAlign: 'center' }}>{name}</Text>
    </View>
  );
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
  stage: { flexDirection: 'row', gap: sideGap },
  figures: { flexDirection: 'row', gap: spacing.sm },
  sideHint: { textAlign: 'center', minHeight: 40 },
  levels: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  levelChoice: { flexGrow: 1, flexShrink: 1, flexBasis: 190, minWidth: 0 },
});
const styles = StyleSheet.create({
  side: { width: sideColumn, borderRadius: radius.group, padding: spacing.lg, gap: spacing.md, justifyContent: 'space-between' },
  sideTop: { gap: spacing.lg },
  bigFigure: { flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center', paddingVertical: spacing.md, paddingHorizontal: spacing.xs, borderRadius: radius.card },
  figure: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs + 2, height: 36, minWidth: 68, paddingHorizontal: spacing.md, borderRadius: radius.pill },
});
