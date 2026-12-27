import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { useHiddenNavigation } from '../../components/AppShell';
import { BackHeader } from '../../components/BackHeader';
import { ConfirmButton } from '../../components/Button';
import { axisPosition, barLevels, levelDb, strongestHz } from '../../domain/spectrum';
import { useI18n } from '../../i18n/I18nProvider';
import { glassSurface } from '../../theme/theme';
import { spacing } from '../../theme/tokens';
import { useReducedMotion, useSizeClass } from '../../theme/useSizeClass';
import { EggIntro } from './EggIntro';
import { gameStyles, useGameRoom } from './gameParts';
import { useMicrophone, type MicrophoneState } from './useMicrophone';

type Reading = Readonly<{ hz: number | null; db: number | null }>;
const maxHeight = 380;
const minHeight = 140;
const axisHeight = 24;
const ticks = [20, 100, 300, 1000, 3000, 10_000, 20_000];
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
  const room = useGameRoom(frame);
  const height = Math.max(minHeight, Math.min(maxHeight, room ?? maxHeight)) - axisHeight;
  const on = state === 'on';
  const problem = problems[state];
  const figure = (value: number | null, unit: string) => (on && value !== null ? `${(Math.round(value) || 0).toLocaleString(locale).replace('-', '−')} ${unit}` : '–');
  return (
    <View role="article" aria-label={t("Visualizzatore di frequenze")} style={gameStyles.root} {...{ dataSet: { gamePage: 'true' } }}>
      <BackHeader title={t("Visualizzatore di frequenze")} onBack={onBack} />
      <EggIntro egg="spectrum" touch={touch} />
      <View style={[gameStyles.card, !wide && gameStyles.cardCompact, glassSurface(colors), styles.card]}>
        <View style={styles.readings}>
          {([[figure(reading.hz, 'Hz'), t("Frequenza più forte")], [figure(reading.db, 'dB'), t("Livello (massimo 0 dB)")]] as const).map(([value, label]) =>
            <View key={label} role="group" aria-label={`${label}: ${value}`} style={styles.reading}>
              <Text variant="headlineMedium" style={gameStyles.number}>{value}</Text>
              <Text variant="bodyMedium" style={[styles.note, { color: colors.onSurfaceVariant }]}>{label}</Text>
            </View>)}
        </View>
        <div ref={frame}>
          <Bars analyser={analyser} on={on} height={height} count={wide ? 56 : 32} onRead={setReading} />
          <div aria-hidden style={{ position: 'relative', height: axisHeight }}>
            {ticks.map((tick) => <div key={tick} style={{ position: 'absolute', bottom: 0, left: `${axisPosition(tick) * 100}%`, transform: 'translateX(-50%)' }}>
              <Text variant="labelSmall" style={{ color: colors.onSurfaceVariant }}>{tick < 1000 ? tick : `${tick / 1000}k`}</Text>
            </div>)}
          </div>
        </div>
        <Text variant="bodyMedium" role="status" style={[styles.note, { color: problem ? colors.error : colors.onSurfaceVariant }]}>
          {t(problem ?? "Il suono resta sul dispositivo e non viene registrato.")}</Text>
        <ConfirmButton style={gameStyles.again} disabled={state === 'asking'} onPress={() => { if (on) stop(); else void start(); }}>
          {on ? t("Ferma") : t("Avvia")}</ConfirmButton>
      </View>
    </View>
  );
}

// Drawn on a canvas at each frame, without renders. With reduced motion a few times a second and without the falling marks.
function Bars({ analyser, on, height, count, onRead }: { analyser: RefObject<AnalyserNode | null>; on: boolean; height: number; count: number; onRead: (reading: Reading) => void }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const node = canvas.current;
    if (!node) return undefined;
    const observer = new ResizeObserver(() => setWidth(node.clientWidth));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const node = canvas.current, context = node?.getContext('2d');
    if (!node || !context || !width) return undefined;
    const ratio = window.devicePixelRatio || 1;
    node.width = Math.round(width * ratio);
    node.height = Math.round(height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    const slot = width / count, bar = Math.max(2, slot * 0.68);
    const marks = new Array<number>(count).fill(0);
    const paint = (levels: readonly number[]) => {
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
    paint(marks);
    if (!on) return undefined;
    const bins = new Uint8Array(analyser.current?.frequencyBinCount ?? 0);
    const samples = new Float32Array(analyser.current?.fftSize ?? 0);
    let request = 0, drawn = 0, read = 0;
    const next = (time: number) => {
      request = requestAnimationFrame(next);
      const source = analyser.current;
      if (!source || (reduced && time - drawn < 250)) return;
      drawn = time;
      source.getByteFrequencyData(bins);
      const binHz = source.context.sampleRate / source.fftSize;
      paint(barLevels(bins, binHz, count));
      // Slow enough to be read.
      if (time - read > 250) {
        read = time;
        source.getFloatTimeDomainData(samples);
        onRead({ hz: strongestHz(bins, binHz), db: levelDb(samples) });
      }
    };
    request = requestAnimationFrame(next);
    return () => cancelAnimationFrame(request);
  }, [analyser, on, width, height, count, colors, reduced, onRead]);
  return <canvas ref={canvas} role="img" aria-label={t("Livello dei suoni dalle frequenze basse alle alte")} style={{ display: 'block', width: '100%', height }} />;
}

const styles = StyleSheet.create({
  card: { maxWidth: 720 },
  readings: { flexDirection: 'row', gap: spacing.md },
  reading: { flex: 1, minWidth: 0, alignItems: 'center' },
  note: { textAlign: 'center' },
});
