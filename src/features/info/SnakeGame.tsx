import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { flushSync } from 'react-dom';
import { View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { useHiddenNavigation } from '../../components/AppShell';
import { BackHeader } from '../../components/BackHeader';
import { ConfirmButton } from '../../components/Button';
import { useHaptics } from '../../components/Haptics';
import { iconShapes } from '../../components/SvgIcon';
import { newSnake, snakePace, step, togglePause, turn, type Heading, type Snake } from '../../domain/snake';
import { useI18n } from '../../i18n/I18nProvider';
import { glassOf, glassSurface } from '../../theme/theme';
import { spacing } from '../../theme/tokens';
import { useReducedMotion, useSizeClass } from '../../theme/useSizeClass';
import { EggIntro } from './EggIntro';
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
  const touch = useMemo(() => window.matchMedia('(pointer: coarse)').matches, []);
  const [game, setGame] = useState<Snake>(() => newGame(wide));
  const frame = useRef<HTMLDivElement>(null);
  const room = useGameRoom(frame);
  const cell = room === null ? maxCell : Math.max(minCell, Math.min(maxCell, Math.floor(room / game.rows)));
  const { status, coins } = game;
  const ended = status === 'won' || status === 'lost';

  useEffect(() => {
    if (status !== 'playing') return undefined;
    // A page out of sight waits for its player.
    const pause = () => setGame((now) => (now.status === 'playing' ? togglePause(now) : now));
    const hidden = () => { if (document.hidden) pause(); };
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('blur', pause);
    return () => { document.removeEventListener('visibilitychange', hidden); window.removeEventListener('blur', pause); };
  }, [status]);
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

  const advance = useCallback(() => setGame((now) => step(now)), []);
  const message = status === 'won' ? t("Hai vinto: campo pieno!") : status === 'lost' ? t("Partita finita!")
    : status === 'paused' ? (touch ? t("In pausa. Tocca il campo per riprendere") : t("In pausa. Premi spazio per riprendere"))
      : touch ? t("Scorri per girare, tocca per la pausa") : t("Frecce per girare, spazio per la pausa");
  const again = <ConfirmButton style={gameStyles.again} onPress={() => setGame(newGame(wide))}>{t("Nuova partita")}</ConfirmButton>;
  return (
    <View role="article" aria-label={t("Snake")} style={gameStyles.root} {...{ dataSet: { gamePage: 'true' } }}>
      <BackHeader title={t("Snake")} onBack={onBack} />
      <EggIntro egg="snake" touch={touch} />
      <View style={[gameStyles.card, !wide && gameStyles.cardCompact, glassSurface(colors), { maxWidth: Math.max(minCard, game.cols * cell + spacing.lg * 2 + 2) }]}>
        <View style={gameStyles.status}>
          <Figure icon={iconShapes.rings} value={String(coins)} label={t("Monete raccolte: {p0}", { p0: coins })} />
          <Text variant={ended ? 'titleMedium' : 'bodyMedium'} role="status" style={[gameStyles.message, ended && gameStyles.number,
            { color: status === 'won' ? colors.primary : status === 'lost' ? colors.error : colors.onSurfaceVariant }]}>{message}</Text>
          {wide && again}
        </View>
        <div ref={frame} style={{ display: 'flex', justifyContent: 'center' }}>
          <Field game={game} cell={cell} pace={snakePace(coins)} onStep={advance} onTurn={(to) => setGame((now) => turn(now, to))} onTap={() => setGame(togglePause)} />
        </div>
        {!wide && again}
      </View>
    </View>
  );
}

// The rules move by whole cells, once every `pace` ms; the drawing glides between them (27 December, on request). One clock for
// both, on the frames, so that a step never comes early or late for the movement. With reduced motion the snake moves by cells.
function Field({ game, cell, pace, onStep, onTurn, onTap }: { game: Snake; cell: number; pace: number; onStep: () => void; onTurn: (to: Heading) => void; onTap: () => void }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const { cols, rows, body, coin, status } = game;
  const line = useRef<SVGPolylineElement>(null);
  const eyes = useRef<SVGGElement>(null);
  const eaten = useRef<SVGGElement>(null);
  const fresh = useRef<SVGGElement>(null);
  // How far the snake is from the last step to the next (0-1). Kept through a pause.
  const progress = useRef(1);
  // Read by the clock, which a coin must not restart.
  const tempo = useRef(pace);
  const center = (index: number) => ({ x: index % cols + 0.5, y: Math.floor(index / cols) + 0.5 });
  const draw = () => {
    const at = reduced || (status !== 'playing' && status !== 'paused') ? 1 : progress.current;
    const between = (from: number, to: number) => {
      const a = center(from), b = center(to);
      return { x: a.x + (b.x - a.x) * at, y: a.y + (b.y - a.y) * at };
    };
    const head = between(body[1]!, body[0]!);
    const points = [head, ...body.slice(1).map(center)];
    if (game.left !== null && at < 1) points.push(between(game.left, body.at(-1)!));
    line.current?.setAttribute('points', points.map(({ x, y }) => `${x.toFixed(3)},${y.toFixed(3)}`).join(' '));
    // The head turns in the first half of the step.
    const angle = (from: number, to: number) => Math.atan2(center(to).y - center(from).y, center(to).x - center(from).x) * 180 / Math.PI;
    const facing = angle(body[1]!, body[0]!), before = body.length > 2 ? angle(body[2]!, body[1]!) : facing;
    const swing = ((facing - before + 540) % 360) - 180;
    eyes.current?.setAttribute('transform', `translate(${head.x.toFixed(3)} ${head.y.toFixed(3)}) rotate(${(before + swing * Math.min(1, at * 2)).toFixed(1)})`);
    // The coin just taken stays until the head covers it.
    eaten.current?.setAttribute('opacity', game.left === null && game.coins > 0 && at < 0.6 ? '1' : '0');
  };
  const latest = useRef(draw);
  useLayoutEffect(() => {
    latest.current = draw;
    tempo.current = pace;
    if (status === 'ready') progress.current = 1;
    draw();
  });
  useEffect(() => {
    if (status !== 'playing') return undefined;
    let last = performance.now(), request = 0;
    const next = (time: number) => {
      request = requestAnimationFrame(next);
      // After a long frame it goes on from where it was, one step at most.
      progress.current += Math.min(1, Math.max(0, time - last) / tempo.current);
      last = time;
      if (progress.current < 1) { latest.current(); return; }
      progress.current -= 1;
      // In this frame: a later render would show the old cells with the new progress, a jump back.
      flushSync(onStep);
    };
    request = requestAnimationFrame(next);
    return () => cancelAnimationFrame(request);
  }, [status, onStep]);
  useLayoutEffect(() => {
    if (reduced) return undefined;
    const pop = fresh.current?.animate([{ transform: 'scale(0)' }, { transform: 'scale(1.15)', offset: 0.7 }, { transform: 'scale(1)' }], { duration: 260, easing: 'ease-out' });
    return () => pop?.cancel();
  }, [coin, reduced]);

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
  const ink = status === 'lost' ? colors.error : colors.primary;
  const coinAt = (index: number) => <>
    <circle cx={center(index).x} cy={center(index).y} r={0.34} fill={colors.tertiaryContainer} strokeWidth={0.12} />
    <circle cx={center(index).x} cy={center(index).y} r={0.12} strokeWidth={0.08} />
  </>;
  return (
    <svg viewBox={`0 0 ${cols} ${rows}`} role="img" aria-label={t("Campo di Snake")} data-status={status}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { from.current = null; }}
      style={{ display: 'block', width: '100%', maxWidth: cols * cell, aspectRatio: `${cols} / ${rows}`, borderRadius: 12, background: glassOf(colors).glass,
        boxShadow: `0 0 0 1px ${colors.outline}`, touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none' }}>
      {coin !== null && <g ref={fresh} fill="none" stroke={colors.tertiary} style={{ transformBox: 'fill-box', transformOrigin: 'center' }}>{coinAt(coin)}</g>}
      <g ref={eaten} fill="none" stroke={colors.tertiary} opacity={0}>{coinAt(body[0]!)}</g>
      <polyline ref={line} fill="none" stroke={ink} strokeWidth={0.76} strokeLinecap="round" strokeLinejoin="round" />
      <g ref={eyes} fill={status === 'lost' ? colors.onError : colors.onPrimary}>
        <circle cx={0.08} cy={-0.17} r={0.09} /><circle cx={0.08} cy={0.17} r={0.09} />
      </g>
    </svg>
  );
}
