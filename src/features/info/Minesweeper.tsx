import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { useHiddenNavigation } from '../../components/AppShell';
import { BackHeader } from '../../components/BackHeader';
import { ConfirmButton } from '../../components/Button';
import { useHaptics } from '../../components/Haptics';
import { useOverlayMotion } from '../../components/Overlay';
import { SegmentedButtons } from '../../components/SegmentedButtons';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { minefieldLevels, minesAround, minesLeft, newMinefield, reveal, toggleFlag, type Minefield, type MinefieldLevel, type MinefieldShape } from '../../domain/minesweeper';
import { useI18n } from '../../i18n/I18nProvider';
import { glassOf, glassSurface } from '../../theme/theme';
import { bezier, transitions } from '../../theme/motion';
import { iconStroke, motion, spacing } from '../../theme/tokens';
import { useSizeClass } from '../../theme/useSizeClass';
import { EggIntro } from './EggIntro';
import { BigFigure, Figure, GameSide, appear, fieldBox, fieldRoom, gameStyles, numberColors, placeStyle, useGameRoom, useGameStage, widthSettled, type Stage } from './gameParts';

const holdToFlag = 400;
const moveSlop = 10;
const maxCell = 44;
const cellGap = 3;
const minCard = 480;
const minCell = 22;
const minLargeCell = 28;
const boardWidth = (cols: number, cell: number) => cols * (cell + cellGap) - cellGap;

// The first game of the easter egg. Nothing is saved: leaving the page ends it.
export function Minesweeper({ onBack }: { onBack: () => void }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const haptic = useHaptics();
  useHiddenNavigation();
  const wide = useSizeClass() !== 'compact';
  const touch = useMemo(() => window.matchMedia('(pointer: coarse)').matches, []);
  const [level, setLevel] = useState<MinefieldLevel>('easy');
  const [mode, setMode] = useState<'open' | 'flag'>('open');
  const [field, setField] = useState<Minefield>(() => newMinefield('easy', wide ? 'wide' : 'tall'));
  const [seconds, setSeconds] = useState(0);
  const frame = useRef<HTMLDivElement>(null);
  // The cells shrink so that the whole game fits the page without scrolling (24 December, on request).
  const place = useRef<HTMLDivElement>(null);
  const measured = useGameStage(place);
  const cellIn = (space: Stage, { cols, rows }: { cols: number; rows: number }) => Math.floor(Math.min((space.width + cellGap) / cols, (space.height + cellGap) / rows)) - cellGap;
  // Not where a game in progress would get cells too small to hit: the other layout has the whole width for them.
  const stage = measured && cellIn(fieldRoom(measured), field.status === 'ready' ? minefieldLevels[level].wide : field) >= minCell ? measured : null;
  const room = useGameRoom(frame, stage);
  const area = stage && fieldRoom(stage);
  // The bigger field only while its cells stay easy to hit: Difficile on a small laptop keeps the smaller one, with larger cells.
  const shapeOf = (next: MinefieldLevel): MinefieldShape => (area && cellIn(area, minefieldLevels[next].large) >= minLargeCell ? 'large' : wide ? 'wide' : 'tall');
  const shape = shapeOf(level);
  // The window changed size: a field not yet touched takes the new shape, a game in progress keeps its own.
  // The bigger one stays while its cells can still be hit: opening Nuova spesa beside it only makes it smaller.
  useLayoutEffect(() => {
    if (field.status !== 'ready' || leaving.current !== null) return;
    const next = newMinefield(level, shape);
    if (next.cols === field.cols && next.rows === field.rows) return;
    if (area && field.cols === minefieldLevels[level].large.cols && cellIn(area, field) >= minCell) return;
    setField(next);
    if (drawn.current) appear(frame.current);
  }, [shape, area?.width]); // eslint-disable-line react-hooks/exhaustive-deps
  const drawn = useRef(false);
  useEffect(() => { drawn.current = true; }, []);
  const cell = room === null ? maxCell : Math.max(minCell, Math.min(maxCell, Math.floor((room + cellGap) / field.rows) - cellGap));
  const outgoing = useRef<Size | null>(null);
  const animate = useOverlayMotion();
  // The difficulty the field leaves for, while it does.
  const leaving = useRef<MinefieldLevel | null>(null);
  const deal = (next: MinefieldLevel) => { setField(newMinefield(next, shapeOf(next))); setSeconds(0); setMode('open'); };
  const start = (next: MinefieldLevel) => {
    const board = frame.current?.querySelector('[role=grid]');
    setLevel(next);
    if (leaving.current !== null) { leaving.current = next; return; }
    if (next === level || !animate || !board) { deal(next); return; }
    leaving.current = next;
    const out = board.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `scale(${fieldScale})` }], { duration: leaveMs, easing: bezier(motion.exitEasing), fill: 'forwards' });
    out.onfinish = () => {
      const aim = leaving.current ?? next;
      leaving.current = null;
      outgoing.current = { width: (board as HTMLElement).offsetWidth, height: frame.current?.offsetHeight ?? 0 };
      flushSync(() => deal(aim));
      out.cancel();
    };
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
  const again = <ConfirmButton style={stage ? undefined : gameStyles.again} onPress={() => start(level)}>{t("Nuova partita")}</ConfirmButton>;
  const left = minesLeft(field);
  const hint = <Text variant={ended ? 'titleMedium' : 'bodyMedium'} role="status" style={[stage ? gameStyles.sideHint : gameStyles.message, ended && gameStyles.number,
    { color: field.status === 'won' ? colors.primary : field.status === 'lost' ? colors.error : colors.onSurfaceVariant }]}>{message}</Text>;
  const touchChoice = touch && <View style={!stage && gameStyles.levelChoice}><SegmentedButtons label={t("Cosa fa un tocco")} value={mode} onChange={setMode} options={[
    { value: 'open', label: t("Scopri") }, { value: 'flag', label: t("Bandierina") }]} /></View>;
  const levels = <SegmentedButtons label={t("Difficoltà")} value={level} onChange={start} vertical={stage !== null} options={[
    { value: 'easy', label: t("Facile") }, { value: 'medium', label: t("Medio") }, { value: 'hard', label: t("Difficile") }]} />;
  const board = <Board cell={stage ? null : cell} frame={frame} outgoing={outgoing} field={field} onAct={act} onFlag={flag} />;
  return (
    <View role="article" aria-label={t("Campo minato")} style={gameStyles.root} {...{ dataSet: { gamePage: 'true' } }}>
      <BackHeader title={t("Campo minato")} onBack={onBack} />
      <EggIntro egg="minesweeper" touch={touch} />
      <div ref={place} style={placeStyle}>
        {stage ? <View style={[gameStyles.stage, { height: stage.height }]}>
          <GameSide action={again}>
            <View style={gameStyles.figures}>
              <BigFigure value={String(left)} name={t("Mine rimaste")} label={t("Mine rimaste: {p0}", { p0: left })} />
              <BigFigure value={time} name={t("Tempo")} label={t("Tempo: {p0}", { p0: time })} />
            </View>
            {levels}
            {touchChoice}
            {hint}
          </GameSide>
          <div style={fieldBox}>{board}</div>
        </View> : <View style={[gameStyles.card, !wide && gameStyles.cardCompact, glassSurface(colors), { maxWidth: Math.max(minCard, boardWidth(field.cols, cell) + spacing.lg * 2 + 2) }, cardTransition]}>
          <View style={gameStyles.levels}>
            <View style={gameStyles.levelChoice}>{levels}</View>
            {wide && again}
          </View>
          <View style={gameStyles.status}>
            <Figure icon={iconShapes.flag} value={String(left)} label={t("Mine rimaste: {p0}", { p0: left })} />
            {hint}
            <Figure icon={iconShapes.clock} value={time} label={t("Tempo: {p0}", { p0: time })} />
          </View>
          {board}
          {/* A mouse has its right button: the choice is only for touch, under the field, near the thumb. */}
          {(touch || !wide) && <View style={gameStyles.levels}>
            {touchChoice}
            {!wide && again}
          </View>}
        </View>}
      </div>
    </View>
  );
}

// A change of difficulty (27 December, on request): the field leaves, the card changes size while it is empty, the new field enters. Always as
// one piece, at its final size. Before, the new cells appeared at once inside a frame still opening, which cut their rows; earlier still, a
// fade per cell looked jerky and two fields fading over each other looked muddled.
const leaveMs = 100;
// Only when the card really changes size (phones keep it almost the same): otherwise the empty card would read as a blink.
const enterDelay = 130;
const enterMs = 260;
const fieldScale = 0.94;
const resizeMs = 220;
const resizeEasing = [0.3, 0, 0.1, 1] as const;
const cardTransition = transitions([['max-width', resizeMs, resizeEasing]]);

// The cells are real buttons in one grid, with a single tab stop: arrows move, Enter or Space open, F places a flag.
// `outgoing`: the size of the field before a change of difficulty.
type Size = Readonly<{ width: number; height: number }>;
// `cell`: the size of the cells, or null to fill the box around (fieldBox).
function Board({ cell, frame, outgoing, field, onAct, onFlag }: { cell: number | null; frame: RefObject<HTMLDivElement | null>; outgoing: RefObject<Size | null>; field: Minefield; onAct: (index: number) => void; onFlag: (index: number) => void }) {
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
  const animate = useOverlayMotion();
  useLayoutEffect(() => {
    const node = frame.current, board = grid.current, before = outgoing.current;
    outgoing.current = null;
    if (!node || !board || before === null || !animate) return undefined;
    const enter = (delay: number) => board.animate([{ opacity: 0, transform: `scale(${fieldScale})` }, { opacity: 1, transform: 'none' }], { duration: enterMs, delay, easing: bezier(motion.enter), fill: 'backwards' });
    if (cell === null) { const running = enter(0); return () => running.cancel(); }
    // The final size, whatever the width of the card is during its transition.
    const width = Math.min(boardWidth(cols, cell), (node.closest('[data-game-page]')?.clientWidth ?? node.clientWidth) - spacing.lg * 2 - 2);
    const height = ((width - cellGap * (cols - 1)) / cols + cellGap) * rows - cellGap;
    const resized = Math.abs(before.height - height) > 12 || Math.abs(before.width - width) > 12;
    const size = { width: `${width}px`, maxWidth: 'none' };
    const running = [
      node.animate([{ height: `${before.height}px` }, { height: `${height}px` }], { duration: resizeMs, easing: bezier(resizeEasing) }),
      board.animate([size, size], { duration: resizeMs }),
      enter(resized ? enterDelay : 0),
    ];
    return () => running.forEach((animation) => animation.cancel());
  }, [cols, rows, cell, animate, frame, outgoing]);
  // In the box of the desktop layout. While the box changes size the field is scaled as one picture, on the compositor: laying out up to 448
  // cells at every frame was too slow (31 December). It takes its real size, sharp, once the box is still.
  const fluid = cell === null;
  useLayoutEffect(() => {
    const board = grid.current, box = frame.current?.parentElement;
    if (!fluid || !board || !box) return undefined;
    let size = 0, timer: ReturnType<typeof setTimeout> | undefined;
    const ideal = () => Math.max(1, Math.min((box.clientWidth + cellGap) / cols, (box.clientHeight + cellGap) / rows) - cellGap);
    const settle = () => {
      size = ideal();
      board.style.setProperty('--cell', `${size}px`);
      board.style.scale = '';
      board.style.willChange = '';
    };
    settle();
    const observer = new ResizeObserver(() => {
      const next = ideal();
      if (Math.abs(next - size) < 0.01 && !board.style.scale) return;
      board.style.willChange = 'scale';
      board.style.scale = String((boardWidth(cols, next)) / boardWidth(cols, size));
      clearTimeout(timer);
      timer = setTimeout(settle, widthSettled);
    });
    observer.observe(box);
    return () => { clearTimeout(timer); observer.disconnect(); board.style.removeProperty('--cell'); board.style.scale = ''; board.style.willChange = ''; };
  }, [fluid, cols, rows, frame]);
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
  const numbers = useMemo(() => numberColors(dark), [dark]);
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
      style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: cellGap,
        ...(cell === null ? { width: `calc(var(--cell) * ${cols} + ${cellGap * (cols - 1)}px)`, flexShrink: 0 }
          : { width: '100%', maxWidth: boardWidth(cols, cell) }),
        alignSelf: 'center', touchAction: 'manipulation', userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none', fontFamily: theme.fonts.titleMedium.fontFamily } as CSSProperties}>
      {Array.from({ length: rows }, (_, row) => <div key={row} role="row" style={{ display: 'contents' }}>
        {Array.from({ length: cols }, (_unused, col) => {
          const index = row * cols + col;
          const open = field.open[index]!, flagged = field.flags[index]!, mined = Boolean(field.mined[index]);
          const kind = open && mined ? 'exploded' : open ? 'open' : ended && mined && !flagged ? 'mine' : ended && flagged && !mined ? 'wrong' : flagged ? 'flag' : 'closed';
          const count = kind === 'open' ? minesAround(field, index) : 0;
          const label = kind === 'exploded' || kind === 'mine' ? t("mina") : kind === 'wrong' ? t("bandierina sbagliata") : kind === 'flag' ? t("bandierina")
            : kind === 'closed' ? t("coperta") : count ? String(count) : t("vuota");
          return <Cell key={col} small={cell !== null && cell < 32} fluid={cell === null} index={index} kind={kind} count={count} tabbable={index === current}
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

type CellProps = { index: number; small: boolean; fluid: boolean; kind: 'closed' | 'open' | 'flag' | 'mine' | 'exploded' | 'wrong'; count: number; tabbable: boolean; label: string; fill: string; border: string; ink: string };
// Covered cells look like keys: a light upper edge and a darker lower one.
const raised = 'inset 0 1px 0 rgba(255, 255, 255, 0.16), inset 0 -3px 0 rgba(0, 0, 0, 0.18)';
const Cell = memo(function Cell({ index, small, fluid, kind, count, tabbable, label, fill, border, ink }: CellProps) {
  const shape = kind === 'flag' || kind === 'wrong' ? iconShapes.flag : kind === 'mine' || kind === 'exploded' ? iconShapes.mine : null;
  return (
    <button type="button" role="gridcell" data-cell={index} data-kind={kind} aria-label={label} tabIndex={tabbable ? 0 : -1} draggable={false}
      style={{ aspectRatio: '1', minWidth: 0, padding: 0, margin: 0, border: `1px solid ${border}`, borderRadius: fluid ? 'calc(var(--cell) * 0.18)' : small ? 6 : 8, boxShadow: kind === 'closed' || kind === 'flag' ? raised : 'none', background: fill, color: ink, cursor: 'pointer',
        display: 'flex', alignItems: 'center', justifyContent: 'center', font: 'inherit', fontSize: fluid ? 'calc(var(--cell) * 0.42)' : small ? 15 : 18, fontWeight: 700, lineHeight: 1,
        transition: 'background-color 150ms cubic-bezier(0.2, 0, 0, 1)' }}>
      {shape && fluid ? <svg aria-hidden viewBox="0 0 24 24" width="48%" height="48%" fill="none" stroke="currentColor" strokeWidth={iconStroke} strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: shape }} />
        : shape ? <SvgIcon shape={shape} size={small ? 15 : 20} color={ink} /> : count > 0 ? count : null}
    </button>
  );
});
