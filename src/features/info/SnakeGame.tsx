import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { useHiddenNavigation } from '../../components/AppShell';
import { ConfirmButton } from '../../components/Button';
import { DoneButton } from '../../components/DoneButton';
import { useHaptics } from '../../components/Haptics';
import { PageHeader } from '../../components/PageHeader';
import { SegmentedButtons } from '../../components/SegmentedButtons';
import { iconShapes } from '../../components/SvgIcon';
import { newSnake, snakeSpeeds, step, togglePause, turn, type Heading, type Snake, type SnakeSpeed } from '../../domain/snake';
import { useI18n } from '../../i18n/I18nProvider';
import { glassOf, glassSurface } from '../../theme/theme';
import { spacing } from '../../theme/tokens';
import { useSizeClass } from '../../theme/useSizeClass';
import { Figure, gameStyles, useGameRoom } from './gameParts';

const maxCell = 30;
const minCell = 12;
const minCard = 480;
// The finger's travel that makes a turn.
const swipe = 18;
const keys: Record<string, Heading> = {
  arrowup: 'up', arrowdown: 'down', arrowleft: 'left', arrowright: 'right', w: 'up', s: 'down', a: 'left', d: 'right',
};
const newGame = (wide: boolean) => (wide ? newSnake(22, 15) : newSnake(15, 19));

// Nothing is saved: leaving the page ends the game.
export function SnakeGame({ onBack }: { onBack: () => void }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const haptic = useHaptics();
  useHiddenNavigation();
  const wide = useSizeClass() !== 'compact';
  const narrow = useWindowDimensions().width < 400;
  const touch = useMemo(() => window.matchMedia('(pointer: coarse)').matches, []);
  const [speed, setSpeed] = useState<SnakeSpeed>('normal');
  const [game, setGame] = useState<Snake>(() => newGame(wide));
  const frame = useRef<HTMLDivElement>(null);
  const room = useGameRoom(frame);
  const cell = room === null ? maxCell : Math.max(minCell, Math.min(maxCell, Math.floor(room / game.rows)));
  const start = (next: SnakeSpeed) => { setSpeed(next); setGame(newGame(wide)); };
  const { status, coins } = game;
  const ended = status === 'won' || status === 'lost';

  useEffect(() => {
    if (status !== 'playing') return undefined;
    const timer = setInterval(() => setGame((now) => step(now)), snakeSpeeds[speed]);
    // A page out of sight waits for its player.
    const pause = () => setGame((now) => (now.status === 'playing' ? togglePause(now) : now));
    const hidden = () => { if (document.hidden) pause(); };
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('blur', pause);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', hidden); window.removeEventListener('blur', pause); };
  }, [status, speed]);
  useEffect(() => { if (coins > 0 || ended) haptic(); }, [coins, ended, haptic]);

  // From the whole page, so that the field needs no focus; a choice, a field or an open panel keeps its own keys.
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey
        || target?.closest('[role="radiogroup"], [role="dialog"], [role="menu"], input, textarea')) return;
      const to = keys[event.key.toLowerCase()];
      if (to) { event.preventDefault(); setGame((now) => turn(now, to)); return; }
      // On a button the space bar presses it.
      if (event.key !== ' ' || event.repeat || target?.closest('button, a, [role="button"]')) return;
      event.preventDefault();
      setGame(togglePause);
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, []);

  const message = status === 'won' ? t("Hai vinto: campo pieno!") : status === 'lost' ? t("Partita finita!")
    : status === 'paused' ? (touch ? t("In pausa. Tocca il campo per riprendere") : t("In pausa. Premi spazio per riprendere"))
      : touch ? t("Scorri per girare, tocca per la pausa") : t("Frecce per girare, spazio per la pausa");
  const again = <ConfirmButton style={gameStyles.again} onPress={() => start(speed)}>{t("Nuova partita")}</ConfirmButton>;
  return (
    <View role="article" aria-label={t("Snake")} style={gameStyles.root} {...{ dataSet: { gamePage: 'true' } }}>
      <PageHeader small={narrow} title={t("Snake")} action={<DoneButton onPress={onBack} />} />
      <View style={[gameStyles.card, !wide && gameStyles.cardCompact, glassSurface(colors), { maxWidth: Math.max(minCard, game.cols * cell + spacing.lg * 2 + 2) }]}>
        <View style={gameStyles.levels}>
          <View style={gameStyles.levelChoice}><SegmentedButtons label={t("Velocità")} value={speed} onChange={start} options={[
            { value: 'slow', label: t("Lenta") }, { value: 'normal', label: t("Normale") }, { value: 'fast', label: t("Veloce") }]} /></View>
          {wide && again}
        </View>
        <View style={gameStyles.status}>
          <Figure icon={iconShapes.rings} value={String(coins)} label={t("Monete raccolte: {p0}", { p0: coins })} />
          <Text variant={ended ? 'titleMedium' : 'bodyMedium'} role="status" style={[gameStyles.message, ended && gameStyles.number,
            { color: status === 'won' ? colors.primary : status === 'lost' ? colors.error : colors.onSurfaceVariant }]}>{message}</Text>
        </View>
        <div ref={frame} style={{ display: 'flex', justifyContent: 'center' }}>
          <Field game={game} cell={cell} onTurn={(to) => setGame((now) => turn(now, to))} onTap={() => setGame(togglePause)} />
        </div>
        {!wide && again}
      </View>
    </View>
  );
}

function Field({ game, cell, onTurn, onTap }: { game: Snake; cell: number; onTurn: (to: Heading) => void; onTap: () => void }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const { cols, rows, body, coin, status } = game;
  // The last turn's point: one long drag makes several turns.
  const from = useRef<{ x: number; y: number; turned: boolean } | null>(null);
  const down = (event: ReactPointerEvent) => {
    if (!event.isPrimary || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    from.current = { x: event.clientX, y: event.clientY, turned: false };
  };
  const move = (event: ReactPointerEvent) => {
    if (!from.current || !event.isPrimary) return;
    const x = event.clientX - from.current.x, y = event.clientY - from.current.y;
    if (Math.max(Math.abs(x), Math.abs(y)) < swipe) return;
    from.current = { x: event.clientX, y: event.clientY, turned: true };
    onTurn(Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : (y > 0 ? 'down' : 'up'));
  };
  const up = () => { if (from.current && !from.current.turned) onTap(); from.current = null; };
  const center = (index: number) => ({ x: index % cols + 0.5, y: Math.floor(index / cols) + 0.5 });
  const head = center(body[0]!);
  const across = game.heading === 'up' || game.heading === 'down';
  return (
    <svg viewBox={`0 0 ${cols} ${rows}`} role="img" aria-label={t("Campo di Snake")} data-status={status}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { from.current = null; }}
      style={{ display: 'block', width: '100%', maxWidth: cols * cell, aspectRatio: `${cols} / ${rows}`, borderRadius: 12, background: glassOf(colors).glass,
        boxShadow: `0 0 0 1px ${colors.outline}`, touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none' }}>
      {coin !== null && <g fill="none" stroke={colors.tertiary}>
        <circle cx={center(coin).x} cy={center(coin).y} r={0.34} fill={colors.tertiaryContainer} strokeWidth={0.12} />
        <circle cx={center(coin).x} cy={center(coin).y} r={0.12} strokeWidth={0.08} />
      </g>}
      <polyline points={body.map((index) => `${center(index).x},${center(index).y}`).join(' ')} fill="none"
        stroke={status === 'lost' ? colors.error : colors.primary} strokeWidth={0.76} strokeLinecap="round" strokeLinejoin="round" />
      {[-0.17, 0.17].map((side) => <circle key={side} cx={head.x + (across ? side : 0)} cy={head.y + (across ? 0 : side)} r={0.09}
        fill={status === 'lost' ? colors.onError : colors.onPrimary} />)}
    </svg>
  );
}
