import { memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { BackButton } from '../../components/BackButton';
import { ConfirmButton } from '../../components/Button';
import { useHaptics } from '../../components/Haptics';
import { SegmentedButtons } from '../../components/SegmentedButtons';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { minesAround, minesLeft, newMinefield, reveal, toggleFlag, type Minefield, type MinefieldLevel } from '../../domain/minesweeper';
import { useI18n } from '../../i18n/I18nProvider';
import { paletteColor } from '../../theme/chartPalette';
import { glassOf, glassSurface } from '../../theme/theme';
import { radius, spacing } from '../../theme/tokens';
import { useSizeClass } from '../../theme/useSizeClass';

const holdToFlag = 400;
const moveSlop = 10;
const maxCell = 44;
const cellGap = 3;
// Chart colours of the numbers 1–8, distinct between neighbours in both themes.
const numberSlots = [0, 2, 1, 6, 4, 8, 3, 7];

// The game of the easter egg. Nothing is saved: leaving the page ends it.
export function Minesweeper({ onBack }: { onBack: () => void }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const haptic = useHaptics();
  const wide = useSizeClass() !== 'compact';
  const touch = useMemo(() => window.matchMedia('(pointer: coarse)').matches, []);
  const [level, setLevel] = useState<MinefieldLevel>('easy');
  const [mode, setMode] = useState<'open' | 'flag'>('open');
  const [field, setField] = useState<Minefield>(() => newMinefield('easy', wide));
  const [seconds, setSeconds] = useState(0);
  const start = (next: MinefieldLevel) => { setLevel(next); setField(newMinefield(next, wide)); setSeconds(0); setMode('open'); };
  useEffect(() => {
    if (field.status !== 'playing') return undefined;
    const timer = setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => clearInterval(timer);
  }, [field.status]);
  useEffect(() => { if (field.status === 'won' || field.status === 'lost') haptic(); }, [field.status, haptic]);
  const flag = useCallback((index: number) => { haptic(); setField((now) => toggleFlag(now, index)); }, [haptic]);
  const act = useCallback((index: number) => setField((now) => (mode === 'flag' && !now.open[index] ? toggleFlag(now, index) : reveal(now, index))), [mode]);
  const muted = { color: colors.onSurfaceVariant };
  const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  const message = field.status === 'won' ? t("Hai vinto in {p0}!", { p0: time }) : field.status === 'lost' ? t("Boom! Hai trovato una mina.")
    : mode === 'flag' ? t("Tocca una casella per mettere o togliere la bandierina.") : touch ? t("Tocca per scoprire, tieni premuto per la bandierina.") : t("Clic per scoprire, clic destro per la bandierina.");
  return (
    <View role="article" aria-label={t("Campo minato")} style={styles.root}>
      <BackButton onPress={onBack} />
      <Text variant="headlineMedium" style={styles.title} accessibilityRole="header" aria-level={1}>{t("Campo minato")}</Text>
      <View style={styles.controls}>
        <SegmentedButtons label={t("Difficoltà")} value={level} onChange={start} options={[
          { value: 'easy', label: t("Facile") }, { value: 'medium', label: t("Medio") }, { value: 'hard', label: t("Difficile") }]} />
        <SegmentedButtons label={t("Cosa fa un tocco")} value={mode} onChange={setMode} options={[
          { value: 'open', label: t("Scopri") }, { value: 'flag', label: t("Bandierina") }]} />
      </View>
      <View style={[styles.card, glassSurface(colors)]}>
        <View style={styles.status}>
          <View style={styles.figure} role="group" aria-label={t("Mine rimaste: {p0}", { p0: minesLeft(field) })}>
            <SvgIcon shape={iconShapes.flag} size={20} color={colors.primary} />
            <Text variant="titleMedium" style={styles.number}>{minesLeft(field)}</Text>
          </View>
          <View style={styles.figure} role="group" aria-label={t("Tempo: {p0}", { p0: time })}>
            <SvgIcon shape={iconShapes.clock} size={20} color={colors.primary} />
            <Text variant="titleMedium" style={styles.number}>{time}</Text>
          </View>
        </View>
        <Board field={field} onAct={act} onFlag={flag} />
        <Text variant={field.status === 'won' || field.status === 'lost' ? 'titleMedium' : 'bodyMedium'} role="status"
          style={[styles.message, field.status === 'won' ? { color: colors.primary } : field.status === 'lost' ? { color: colors.error } : muted]}>{message}</Text>
        <ConfirmButton style={styles.again} onPress={() => start(level)}>{t("Nuova partita")}</ConfirmButton>
      </View>
    </View>
  );
}

// The cells are real buttons in one grid, with a single tab stop: arrows move, Enter or Space open, F places a flag.
function Board({ field, onAct, onFlag }: { field: Minefield; onAct: (index: number) => void; onFlag: (index: number) => void }) {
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
  const numbers = useMemo(() => numberSlots.map((slot) => paletteColor(slot, dark)), [dark]);
  const ended = status === 'won' || status === 'lost';
  return (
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
      style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: cellGap, width: '100%', maxWidth: cols * (maxCell + cellGap) - cellGap,
        alignSelf: 'center', touchAction: 'manipulation', userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none', fontFamily: theme.fonts.titleMedium.fontFamily } as CSSProperties}>
      {Array.from({ length: rows }, (_, row) => <div key={row} role="row" style={{ display: 'contents' }}>
        {Array.from({ length: cols }, (_unused, col) => {
          const index = row * cols + col;
          const open = field.open[index]!, flagged = field.flags[index]!, mined = Boolean(field.mined[index]);
          const kind = open && mined ? 'exploded' : open ? 'open' : ended && mined && !flagged ? 'mine' : ended && flagged && !mined ? 'wrong' : flagged ? 'flag' : 'closed';
          const count = kind === 'open' ? minesAround(field, index) : 0;
          const label = kind === 'exploded' || kind === 'mine' ? t("mina") : kind === 'wrong' ? t("bandierina sbagliata") : kind === 'flag' ? t("bandierina")
            : kind === 'closed' ? t("coperta") : count ? String(count) : t("vuota");
          return <Cell key={col} index={index} kind={kind} count={count} tabbable={index === current}
            label={t("Riga {p0}, colonna {p1}: {p2}", { p0: row + 1, p1: col + 1, p2: label })}
            fill={kind === 'exploded' ? colors.errorContainer : kind === 'open' ? 'transparent' : kind === 'closed' || kind === 'flag' ? colors.secondaryContainer : glass.glass}
            border={kind === 'open' ? glass.glassBorder : 'transparent'}
            ink={kind === 'exploded' ? colors.onErrorContainer : kind === 'wrong' ? colors.error : kind === 'flag' ? colors.onSecondaryContainer
              : kind === 'mine' ? colors.onSurface : numbers[count - 1] ?? colors.onSurface} />;
        })}
      </div>)}
    </div>
  );
}

type CellProps = { index: number; kind: 'closed' | 'open' | 'flag' | 'mine' | 'exploded' | 'wrong'; count: number; tabbable: boolean; label: string; fill: string; border: string; ink: string };
const Cell = memo(function Cell({ index, kind, count, tabbable, label, fill, border, ink }: CellProps) {
  const shape = kind === 'flag' || kind === 'wrong' ? iconShapes.flag : kind === 'mine' || kind === 'exploded' ? iconShapes.mine : null;
  return (
    <button type="button" role="gridcell" data-cell={index} aria-label={label} tabIndex={tabbable ? 0 : -1} draggable={false}
      style={{ aspectRatio: '1', minWidth: 0, padding: 0, margin: 0, border: `1px solid ${border}`, borderRadius: radius.groupInner, background: fill, color: ink, cursor: 'pointer',
        display: 'flex', alignItems: 'center', justifyContent: 'center', font: 'inherit', fontSize: 18, fontWeight: 700, lineHeight: 1,
        transition: 'background-color 150ms cubic-bezier(0.2, 0, 0, 1)' }}>
      {shape ? <SvgIcon shape={shape} size={20} color={ink} /> : count > 0 ? count : null}
    </button>
  );
});

const styles = StyleSheet.create({
  root: { gap: spacing.lg },
  title: { fontWeight: '700' },
  controls: { gap: spacing.md, width: '100%', maxWidth: 480 },
  card: { borderRadius: radius.group, padding: spacing.md, gap: spacing.lg },
  status: { flexDirection: 'row', justifyContent: 'center', gap: spacing.xxl },
  figure: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  number: { fontWeight: '700', fontVariant: ['tabular-nums'] },
  message: { textAlign: 'center' },
  again: { alignSelf: 'center' },
});
