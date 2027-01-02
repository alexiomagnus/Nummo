import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { useHiddenNavigation } from '../../components/AppShell';
import { BackHeader } from '../../components/BackHeader';
import { ConfirmButton } from '../../components/Button';
import { axisStops, barLevels, levelDb, strongestHz } from '../../domain/spectrum';
import { useI18n } from '../../i18n/I18nProvider';
import { glassOf, glassSurface } from '../../theme/theme';
import { radius, spacing } from '../../theme/tokens';
import { useReducedMotion, useSizeClass } from '../../theme/useSizeClass';
import { EggIntro } from './EggIntro';
import { gameStyles, placeStyle, useGameRoom, useGameStage } from './gameParts';
import { useMicrophone, type MicrophoneState } from './useMicrophone';

type Reading = Readonly<{ hz: number | null; db: number | null }>;
const maxHeight = 380;
const minHeight = 140;
const axisHeight = 24;
// Desktop: the bars above, what they were in the last seconds below (31 December, on request, chosen among three drawings).
const historySeconds = 8;
const barsShare = 0.54;
const trailWidth = 1920;
// Half the width of the first and last label of the axis.
const labelInset = 18;
const problems: Partial<Record<MicrophoneState, string>> = {
  refused: "Microfono non consentito. Controlla i permessi del browser o dell’app.",
  missing: "Microfono non disponibile su questo dispositivo.",
  outdated: "Aggiorna l’app Android per usare il microfono qui.",
};

// The sound around, as bars from low to high frequencies. Nothing is recorded (useMicrophone).
export function Spectrum({ onBack }: { onBack: () => void }) {
  const { t, locale } = useI18n();
  const { colors } = useTheme();
  useHiddenNavigation();
  const wide = useSizeClass() !== 'compact';
  const touch = useMemo(() => window.matchMedia('(pointer: coarse)').matches, []);
  const { state, analyser, start, stop } = useMicrophone();
  const [reading, setReading] = useState<Reading>({ hz: null, db: null });
  const frame = useRef<HTMLDivElement>(null);
  const place = useRef<HTMLDivElement>(null);
  const stage = useGameStage(place);
  const room = useGameRoom(frame, stage);
  const height = stage ? Math.round(stage.height * barsShare) - axisHeight : Math.max(minHeight, Math.min(maxHeight, room ?? maxHeight)) - axisHeight;
  const on = state === 'on';
  const problem = problems[state];
  const figure = (value: number | null, unit: string) => (on && value !== null ? `${(Math.round(value) || 0).toLocaleString(locale).replace('-', '−')} ${unit}` : '–');
  const readings = ([[figure(reading.hz, 'Hz'), t("Frequenza più forte")], [figure(reading.db, 'dB'), t("Livello (massimo 0 dB)")]] as const).map(([value, label]) =>
    <View key={label} role="group" aria-label={`${label}: ${value}`} style={stage ? styles.headReading : styles.reading}>
      <Text variant={stage ? 'titleLarge' : 'headlineMedium'} style={gameStyles.number}>{value}</Text>
      <Text variant={stage ? 'bodySmall' : 'bodyMedium'} style={[styles.note, { color: colors.onSurfaceVariant }]}>{label}</Text>
    </View>);
  const note = <Text variant="bodyMedium" role="status" style={[styles.note, { color: problem ? colors.error : colors.onSurfaceVariant }]}>
    {t(problem ?? "Il suono resta sul dispositivo e non viene registrato.")}</Text>;
  const button = <ConfirmButton style={gameStyles.again} disabled={state === 'asking'} onPress={() => { if (on) stop(); else void start(); }}>
    {on ? t("Ferma") : t("Avvia")}</ConfirmButton>;
  const axis = <div aria-hidden style={{ position: 'relative', height: axisHeight }}>
    {axisStops.map((hz, index) => {
      const last = axisStops.length - 1;
      // The ends stay inside the bars; the others where axisPosition puts them.
      return <div key={hz} style={{ position: 'absolute', bottom: 0, whiteSpace: 'nowrap',
        ...(index === 0 ? { left: 0 } : index === last ? { right: 0 } : { left: `calc(${labelInset}px + (100% - ${2 * labelInset}px) * ${index / last})`, transform: 'translateX(-50%)' }) }}>
        <Text variant="labelSmall" style={{ color: colors.onSurfaceVariant }}>{hz < 1000 ? `${hz} Hz` : `${hz / 1000} kHz`}</Text>
      </div>;
    })}
  </div>;
  return (
    <View role="article" aria-label={t("Visualizzatore di frequenze")} style={gameStyles.root} {...{ dataSet: { gamePage: 'true' } }}>
      <BackHeader title={t("Visualizzatore di frequenze")} onBack={onBack} action={stage ? <View style={styles.head}>{readings}{button}</View> : undefined} />
      <EggIntro egg="spectrum" touch={touch} />
      <div ref={place} style={placeStyle}>
        {stage ? <Bars analyser={analyser} on={on} height={height} count={Math.min(120, Math.floor(stage.width / 11))} onRead={setReading}
          axis={axis} history={stage.height - height - axisHeight - spacing.sm} idle={note} />
          : <View style={[gameStyles.card, !wide && gameStyles.cardCompact, glassSurface(colors), styles.card]}>
            <View style={styles.readings}>{readings}</View>
            <div ref={frame}><Bars analyser={analyser} on={on} height={height} count={wide ? 56 : 32} onRead={setReading} axis={axis} /></div>
            {note}
            {button}
          </View>}
      </div>
    </View>
  );
}

// Drawn on a canvas at each frame, without renders. `history`: the height of the last seconds under the axis, the newest on top, stronger
// where the sound was; `idle` is written there while the microphone is off. With reduced motion a few times a second and without the falling marks.
function Bars({ analyser, on, height, count, onRead, axis, history = 0, idle }: { analyser: RefObject<AnalyserNode | null>; on: boolean; height: number; count: number; onRead: (reading: Reading) => void; axis: ReactNode; history?: number; idle?: ReactNode }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const canvas = useRef<HTMLCanvasElement>(null);
  const past = useRef<HTMLCanvasElement>(null);
  // Kept when the page changes width (Nuova spesa beside it): the falling marks, and whether the history belongs to this listening.
  const falling = useRef<number[]>([]);
  const listening = useRef(false);
  useEffect(() => {
    const node = canvas.current, context = node?.getContext('2d');
    if (!node || !context ) return undefined;
    const ratio = window.devicePixelRatio || 1;
    let width = 0, slot = 0, bar = 0;
    const fit = () => {
      width = node.clientWidth;
      node.width = Math.round(width * ratio);
      node.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      slot = width / count;
      bar = Math.max(2, slot * 0.68);
    };
    const kept = on && listening.current ? falling.current : [];
    const marks = Array.from({ length: count }, (_, index) => kept[Math.floor(index * kept.length / count)] ?? 0);
    falling.current = marks;
    let last: readonly number[] = new Array<number>(count).fill(0);
    const paint = (levels: readonly number[]) => {
      last = levels;
      context.clearRect(0, 0, width, height);
      levels.forEach((level, index) => {
        const x = index * slot + (slot - bar) / 2, tall = Math.max(3, level * (height - 6));
        context.fillStyle = colors.primary;
        context.beginPath();
        context.roundRect(x, height - tall, bar, tall, Math.min(bar / 2, tall / 2));
        context.fill();
        if (reduced) return;
        marks[index] = Math.max(level, marks[index]! - 0.006);
        if (marks[index]! < 0.03) return;
        context.fillStyle = colors.tertiary;
        context.fillRect(x, height - marks[index]! * (height - 6) - 5, bar, 2);
      });
    };
    fit();
    paint(last);
    // In the same frame as the new width, before it is drawn.
    const observer = new ResizeObserver(() => { if (node.clientWidth !== width) { fit(); paint(last); } });
    observer.observe(node);
    const trail = past.current, trailContext = trail?.getContext('2d');
    // Its columns are few and wide: a fixed width, stretched in CSS, keeps the picture while the page changes size.
    const tall = Math.round(history * ratio);
    if (trail && (!on || !listening.current || trail.height !== tall || trail.width !== trailWidth)) { trail.width = trailWidth; trail.height = tall; }
    listening.current = on;
    // The picture moves down by whole pixels, as many as the time passed; what is left counts at the next frame.
    let owed = 0;
    const scroll = (levels: readonly number[], elapsed: number) => {
      if (!trail || !trailContext || !trail.height) return;
      owed += Math.min(elapsed, 500) * trail.height / (historySeconds * 1000);
      const rows = Math.floor(owed);
      if (rows < 1) return;
      owed -= rows;
      trailContext.globalAlpha = 1;
      trailContext.globalCompositeOperation = 'copy';
      trailContext.drawImage(trail, 0, rows);
      trailContext.globalCompositeOperation = 'source-over';
      trailContext.fillStyle = colors.tertiary;
      levels.forEach((level, index) => {
        const from = Math.round(index * trail.width / count);
        trailContext.globalAlpha = level ** 1.5;
        trailContext.fillRect(from, 0, Math.round((index + 1) * trail.width / count) - from, rows);
      });
    };
    if (!on) return () => observer.disconnect();
    const bins = new Uint8Array(analyser.current?.frequencyBinCount ?? 0);
    const samples = new Float32Array(analyser.current?.fftSize ?? 0);
    let request = 0, drawn = 0, read = 0;
    const next = (time: number) => {
      request = requestAnimationFrame(next);
      const source = analyser.current;
      if (!source || (reduced && time - drawn < 250)) return;
      const elapsed = drawn ? time - drawn : 0;
      drawn = time;
      source.getByteFrequencyData(bins);
      const binHz = source.context.sampleRate / source.fftSize;
      const levels = barLevels(bins, binHz, count, labelInset / width);
      paint(levels);
      scroll(levels, elapsed);
      // Slow enough to be read.
      if (time - read > 250) {
        read = time;
        source.getFloatTimeDomainData(samples);
        onRead({ hz: strongestHz(bins, binHz), db: levelDb(samples) });
      }
    };
    request = requestAnimationFrame(next);
    return () => { cancelAnimationFrame(request); observer.disconnect(); };
  }, [analyser, on, height, history, count, colors, reduced, onRead]);
  const moment = (text: string, edge: object) => <div style={{ position: 'absolute', right: spacing.md, ...edge }}>
    <Text variant="labelSmall" style={{ color: colors.onSurfaceVariant }}>{text}</Text></div>;
  return <>
    <canvas ref={canvas} role="img" aria-label={t("Livello dei suoni dalle frequenze basse alle alte")} style={{ display: 'block', width: '100%', height }} />
    {axis}
    {history > 0 && <div style={{ position: 'relative', height: history, marginTop: spacing.sm, borderRadius: radius.card, overflow: 'hidden', background: glassOf(colors).glass, boxShadow: `inset 0 0 0 1px ${glassOf(colors).glassBorder}` }}>
      <canvas ref={past} role="img" aria-label={t("Suoni degli ultimi {p0} secondi", { p0: historySeconds })} style={{ display: 'block', width: '100%', height: '100%' }} />
      {on ? <>{moment(t("Adesso"), { top: spacing.sm })}{moment(t("{p0} secondi fa", { p0: historySeconds }), { bottom: spacing.sm })}</>
        : <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: spacing.lg }}>{idle}</div>}
    </div>}
  </>;
}

const styles = StyleSheet.create({
  card: { maxWidth: 720 },
  readings: { flexDirection: 'row', gap: spacing.md },
  reading: { flex: 1, minWidth: 0, alignItems: 'center' },
  // In the row of the title.
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.xl },
  headReading: { alignItems: 'center', minWidth: 132 },
  note: { textAlign: 'center' },
});
