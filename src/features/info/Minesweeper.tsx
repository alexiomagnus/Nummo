import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { useHiddenNavigation } from '../../components/AppShell';
import { ConfirmButton } from '../../components/Button';
import { DoneButton } from '../../components/DoneButton';
import { useHaptics } from '../../components/Haptics';
import { useOverlayMotion } from '../../components/Overlay';
import { logoSvg } from '../../components/Logo';
import { PageHeader } from '../../components/PageHeader';
import { SegmentedButtons } from '../../components/SegmentedButtons';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { minesAround, minesLeft, newMinefield, reveal, toggleFlag, type Minefield, type MinefieldLevel } from '../../domain/minesweeper';
import { useI18n } from '../../i18n/I18nProvider';
import { paletteColor } from '../../theme/chartPalette';
import { glassOf, glassSurface } from '../../theme/theme';
import { bezier, transitions } from '../../theme/motion';
import { radius, spacing } from '../../theme/tokens';
import { useSizeClass } from '../../theme/useSizeClass';

const holdToFlag = 400;
const moveSlop = 10;
const maxCell = 44;
const cellGap = 3;
const minCard = 480;
const minCell = 22;
const boardWidth = (cols: number, cell: number) => cols * (cell + cellGap) - cellGap;
// Chart colours of the numbers 1–8, distinct between neighbours in both themes (darkened on the light one, to read as text).
const numberSlots = [0, 2, 1, 6, 4, 8, 3, 7];

// The game of the easter egg. Nothing is saved: leaving the page ends it.
export function Minesweeper({ onBack }: { onBack: () => void }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const haptic = useHaptics();
  useHiddenNavigation();
  const wide = useSizeClass() !== 'compact';
  // One line for the title beside «Fatto» on the narrowest phones.
  const narrow = useWindowDimensions().width < 400;
  const touch = useMemo(() => window.matchMedia('(pointer: coarse)').matches, []);
  const [level, setLevel] = useState<MinefieldLevel>('easy');
  const [mode, setMode] = useState<'open' | 'flag'>('open');
  const [field, setField] = useState<Minefield>(() => newMinefield('easy', wide));
  const [seconds, setSeconds] = useState(0);
  const frame = useRef<HTMLDivElement>(null);
  // The cells shrink so that the whole game fits the page without scrolling (24 December, on request). `room` is the
  // height left for the field: the page's scroller less everything else.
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
  }, []);
  const cell = room === null ? maxCell : Math.max(minCell, Math.min(maxCell, Math.floor((room + cellGap) / field.rows) - cellGap));
  const outgoing = useRef<Outgoing | null>(null);
  const start = (next: MinefieldLevel) => {
    const board = frame.current?.querySelector<HTMLElement>('[role=grid]');
    if (next !== level && frame.current && board) {
      outgoing.current = { board: board.cloneNode(true) as HTMLElement, width: board.offsetWidth, height: frame.current.offsetHeight };
    }
    setLevel(next); setField(newMinefield(next, wide)); setSeconds(0); setMode('open');
  };
  useEffect(() => {
    if (field.status !== 'playing') return undefined;
    const timer = setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => clearInterval(timer);
  }, [field.status]);
  useEffect(() => { if (field.status === 'won' || field.status === 'lost') haptic(); }, [field.status, haptic]);
  const flag = useCallback((index: number) => { haptic(); setField((now) => toggleFlag(now, index)); }, [haptic]);
  const act = useCallback((index: number) => setField((now) => (mode === 'flag' && !now.open[index] ? toggleFlag(now, index) : reveal(now, index))), [mode]);
  const ended = field.status === 'won' || field.status === 'lost';
  const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  const message = field.status === 'won' ? t("Hai vinto in {p0}!", { p0: time }) : field.status === 'lost' ? t("Boom! Hai trovato una mina.")
    : mode === 'flag' ? t("Tocca per la bandierina") : touch ? t("Tieni premuto per la bandierina") : t("Clic destro per la bandierina");
  // Beside the difficulty on wide windows and beside the touch choice on phones: height is what the field needs. On the narrowest it wraps.
  const again = <ConfirmButton style={styles.again} onPress={() => start(level)}>{t("Nuova partita")}</ConfirmButton>;
  return (
    <View role="article" aria-label={t("Campo minato")} style={styles.root} {...{ dataSet: { gamePage: 'true' } }}>
      <PageHeader small={narrow} title={t("Campo minato")} action={<DoneButton onPress={onBack} />} />
      <View style={[styles.card, !wide && styles.cardCompact, glassSurface(colors), { maxWidth: Math.max(minCard, boardWidth(field.cols, cell) + spacing.lg * 2 + 2) }, cardTransition]}>
        <View style={styles.levels}>
          <View style={styles.levelChoice}><SegmentedButtons label={t("Difficoltà")} value={level} onChange={start} options={[
            { value: 'easy', label: t("Facile") }, { value: 'medium', label: t("Medio") }, { value: 'hard', label: t("Difficile") }]} /></View>
          {wide && again}
        </View>
        <View style={styles.status}>
          <Figure icon={iconShapes.flag} value={String(minesLeft(field))} label={t("Mine rimaste: {p0}", { p0: minesLeft(field) })} />
          <Text variant={ended ? 'titleMedium' : 'bodyMedium'} role="status" style={[styles.message, ended && styles.number,
            { color: field.status === 'won' ? colors.primary : field.status === 'lost' ? colors.error : colors.onSurfaceVariant }]}>{message}</Text>
          <Figure icon={iconShapes.clock} value={time} label={t("Tempo: {p0}", { p0: time })} />
        </View>
        <Board cell={cell} level={level} frame={frame} outgoing={outgoing} field={field} onAct={act} onFlag={flag} />
        {/* A mouse has its right button: the choice is only for touch, under the field, near the thumb. */}
        {(touch || !wide) && <View style={styles.levels}>
          {touch && <View style={styles.levelChoice}><SegmentedButtons label={t("Cosa fa un tocco")} value={mode} onChange={setMode} options={[
            { value: 'open', label: t("Scopri") }, { value: 'flag', label: t("Bandierina") }]} /></View>}
          {!wide && again}
        </View>}
      </View>
    </View>
  );
}

// Slower and with a softer start than the state changes of the controls: a large surface moves.
const resizeMs = 460;
const resizeEasing = [0.4, 0, 0.1, 1] as const;
const cardTransition = transitions([['max-width', resizeMs, resizeEasing]]);

function Figure({ icon, value, label }: { icon: string; value: string; label: string }) {
  const { colors } = useTheme();
  return (
    <View role="group" aria-label={label} style={[styles.figure, { backgroundColor: colors.secondaryContainer }]}>
      <SvgIcon shape={icon} size={18} color={colors.onSecondaryContainer} />
      <Text variant="titleSmall" style={[styles.number, { color: colors.onSecondaryContainer }]}>{value}</Text>
    </View>
  );
}

// The cells are real buttons in one grid, with a single tab stop: arrows move, Enter or Space open, F places a flag.
// The field as it was before a change of difficulty: a copy of its cells and the size on screen.
type Outgoing = { board: HTMLElement; width: number; height: number };
function Board({ cell, level, frame, outgoing, field, onAct, onFlag }: { cell: number; level: MinefieldLevel; frame: RefObject<HTMLDivElement | null>; outgoing: RefObject<Outgoing | null>; field: Minefield; onAct: (index: number) => void; onFlag: (index: number) => void }) {
  const { t } = useI18n();
  const theme = useTheme();
  const { colors, dark } = theme;
  const glass = glassOf(colors);
  const grid = useRef<HTMLDivElement>(null);
  const [cursor, setCursor] = useState(0);
  const press = useRef<{ x: number; y: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  // The press became a flag: the click that follows does nothing.
  const consumed = useRef(false);
  const release = () => { if (press.current) clearTimeout(press.current.timer); press.current = null; };
  useEffect(() => release, []);
  const { cols, rows, status } = field;
  // Another difficulty (24 December, on request): the old field fades out while the new one, already at its final size, fades in
  // behind it first (the field never dims halfway), and the frame around them opens or closes with the card. The cells never change size and there is one fade for the
  // whole field: a fade per cell and cells growing with the card looked jerky (user's report, same day).
  const animate = useOverlayMotion();
  useLayoutEffect(() => {
    const node = frame.current, board = grid.current, before = outgoing.current;
    outgoing.current = null;
    if (!node || !board || !before || !animate) return undefined;
    // The final size, whatever the width of the card is during its transition.
    const width = Math.min(boardWidth(cols, cell), (node.closest('[data-game-page]')?.clientWidth ?? node.clientWidth) - spacing.lg * 2 - 2);
    const height = ((width - cellGap * (cols - 1)) / cols + cellGap) * rows - cellGap;
    const old = before.board;
    old.inert = true;
    old.setAttribute('aria-hidden', 'true');
    Object.assign(old.style, { position: 'absolute', top: '0', left: '50%', width: `${before.width}px`, maxWidth: 'none', transform: 'translateX(-50%)', pointerEvents: 'none' });
    node.append(old);
    const easing = bezier(resizeEasing);
    const size = { width: `${width}px`, maxWidth: 'none' };
    const running = [
      node.animate([{ height: `${before.height}px`, overflow: 'hidden' }, { height: `${height}px`, overflow: 'hidden' }], { duration: resizeMs, easing }),
      board.animate([size, size], { duration: resizeMs }),
      board.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: 'ease-out' }),
      old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, delay: 140, easing: 'ease-in-out', fill: 'both' }),
    ];
    running[3]!.onfinish = () => old.remove();
    return () => { running.forEach((animation) => animation.cancel()); old.remove(); };
  }, [level, cols, rows, cell, animate, frame, outgoing]);
  const current = Math.min(cursor, cols * rows - 1);
  const indexOf = (target: EventTarget) => {
    const cell = target instanceof Element ? target.closest<HTMLElement>('[data-cell]') : null;
    return cell ? Number(cell.dataset.cell) : null;
  };
  const down = (event: ReactPointerEvent) => {
    consumed.current = false;
    release();
    const index = indexOf(event.target);
    if (index === null || event.pointerType === 'mouse') return;
    press.current = { x: event.clientX, y: event.clientY, timer: setTimeout(() => { consumed.current = true; onFlag(index); }, holdToFlag) };
  };
  const move = (event: ReactPointerEvent) => {
    if (press.current && Math.hypot(event.clientX - press.current.x, event.clientY - press.current.y) > moveSlop) release();
  };
  const key = (event: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols }[event.key];
    if (event.key.toLowerCase() === 'f') { event.preventDefault(); onFlag(current); return; }
    if (step === undefined) return;
    event.preventDefault();
    const next = current + step;
    if (next < 0 || next >= cols * rows || (Math.abs(step) === 1 && Math.floor(next / cols) !== Math.floor(current / cols))) return;
    setCursor(next);
    grid.current?.querySelector<HTMLElement>(`[data-cell="${next}"]`)?.focus();
  };
  // Covered cells carry the Nummo mark (24 December, on request), one image shared by all of them.
  const mark = useMemo(() => coveredMark(colors.onPrimaryContainer), [colors.onPrimaryContainer]);
  const numbers = useMemo(() => numberSlots.map((slot) => dark ? paletteColor(slot, dark) : `color-mix(in srgb, ${paletteColor(slot, dark)} 62%, black)`), [dark]);
  const ended = status === 'won' || status === 'lost';
  return (
    <div ref={frame} style={{ display: 'flex', flexDirection: 'column', position: 'relative' }}>
    <div ref={grid} role="grid" aria-label={t("Campo minato")} onPointerDown={down} onPointerMove={move} onPointerUp={release} onPointerCancel={release}
      onKeyDown={key} onContextMenu={(event) => {
        event.preventDefault();
        const index = indexOf(event.target);
        // Touch: the long press above has already placed the flag.
        if (index !== null && (event.nativeEvent as globalThis.PointerEvent).pointerType === 'mouse') onFlag(index);
      }}
      onClick={(event) => {
        const index = indexOf(event.target);
        if (index === null) return;
        setCursor(index);
        if (consumed.current) { consumed.current = false; return; }
        onAct(index);
      }}
      style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: cellGap, width: '100%', maxWidth: boardWidth(cols, cell),
        alignSelf: 'center', touchAction: 'manipulation', userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none', fontFamily: theme.fonts.titleMedium.fontFamily } as CSSProperties}>
      {Array.from({ length: rows }, (_, row) => <div key={row} role="row" style={{ display: 'contents' }}>
        {Array.from({ length: cols }, (_unused, col) => {
          const index = row * cols + col;
          const open = field.open[index]!, flagged = field.flags[index]!, mined = Boolean(field.mined[index]);
          const kind = open && mined ? 'exploded' : open ? 'open' : ended && mined && !flagged ? 'mine' : ended && flagged && !mined ? 'wrong' : flagged ? 'flag' : 'closed';
          const count = kind === 'open' ? minesAround(field, index) : 0;
          const label = kind === 'exploded' || kind === 'mine' ? t("mina") : kind === 'wrong' ? t("bandierina sbagliata") : kind === 'flag' ? t("bandierina")
            : kind === 'closed' ? t("coperta") : count ? String(count) : t("vuota");
          return <Cell key={col} small={cell < 32} mark={kind === 'closed' ? mark : undefined} index={index} kind={kind} count={count} tabbable={index === current}
            label={t("Riga {p0}, colonna {p1}: {p2}", { p0: row + 1, p1: col + 1, p2: label })}
            fill={kind === 'exploded' ? colors.errorContainer : kind === 'open' ? 'transparent' : kind === 'closed' || kind === 'flag' ? colors.primaryContainer : glass.glass}
            border={kind === 'open' ? glass.glassBorder : 'transparent'}
            ink={kind === 'exploded' ? colors.onErrorContainer : kind === 'wrong' ? colors.error : kind === 'flag' ? colors.onPrimaryContainer
              : kind === 'mine' ? colors.onSurface : numbers[count - 1] ?? colors.onSurface} />;
        })}
      </div>)}
    </div>
    </div>
  );
}

type CellProps = { index: number; small: boolean; mark: string | undefined; kind: 'closed' | 'open' | 'flag' | 'mine' | 'exploded' | 'wrong'; count: number; tabbable: boolean; label: string; fill: string; border: string; ink: string };
const coveredMark = (color: string) => `url("data:image/svg+xml,${encodeURIComponent(logoSvg(color, 0.42))}")`;
// Covered cells look like keys: a light upper edge and a darker lower one.
const raised = 'inset 0 1px 0 rgba(255, 255, 255, 0.16), inset 0 -3px 0 rgba(0, 0, 0, 0.18)';
const Cell = memo(function Cell({ index, small, mark, kind, count, tabbable, label, fill, border, ink }: CellProps) {
  const shape = kind === 'flag' || kind === 'wrong' ? iconShapes.flag : kind === 'mine' || kind === 'exploded' ? iconShapes.mine : null;
  return (
    <button type="button" role="gridcell" data-cell={index} data-kind={kind} aria-label={label} tabIndex={tabbable ? 0 : -1} draggable={false}
      style={{ aspectRatio: '1', minWidth: 0, padding: 0, margin: 0, border: `1px solid ${border}`, borderRadius: small ? 6 : 8, boxShadow: kind === 'closed' || kind === 'flag' ? raised : 'none', backgroundColor: fill, backgroundImage: mark, backgroundPosition: 'center', backgroundRepeat: 'no-repeat', backgroundSize: '56%', color: ink, cursor: 'pointer',
        display: 'flex', alignItems: 'center', justifyContent: 'center', font: 'inherit', fontSize: small ? 15 : 18, fontWeight: 700, lineHeight: 1,
        transition: 'background-color 150ms cubic-bezier(0.2, 0, 0, 1)' }}>
      {shape ? <SvgIcon shape={shape} size={small ? 15 : 20} color={ink} /> : count > 0 ? count : null}
    </button>
  );
});

const styles = StyleSheet.create({
  root: { gap: spacing.lg },
  card: { borderRadius: radius.group, padding: spacing.lg, gap: spacing.lg, width: '100%', alignSelf: 'center' },
  // Two lines of the hint fit: the field never moves when the message changes.
  status: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, minHeight: 48 },
  figure: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs + 2, height: 36, minWidth: 68, paddingHorizontal: spacing.md, borderRadius: radius.pill },
  number: { fontWeight: '700', fontVariant: ['tabular-nums'] },
  message: { textAlign: 'center', flex: 1, minWidth: 0 },
  again: { alignSelf: 'center' },
  // Phones: tighter, and clear of the system bar below (24 December, on request).
  cardCompact: { gap: spacing.md, marginBottom: spacing.sm },
  levels: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  levelChoice: { flexGrow: 1, flexShrink: 1, flexBasis: 190, minWidth: 0 },
});
