import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { useHaptics } from '../../components/Haptics';
import { useI18n } from '../../i18n/I18nProvider';
import { useTextScale } from '../../theme/useTextScale';

export type RingPart = Readonly<{ id: string; name: string; color: string; amount: number }>;

const size = 236, stroke = 30, middle = size / 2, radius = 101, hit = 48, grip = 26, gap = 5;
const turn = 2 * Math.PI;

// The expense as a ring shared among the people (2 January 2027, chosen by the user among six drawings): a handle on every border, dragged to move
// money between the two neighbours. Only the handles take the finger, so the page still scrolls from the ring. `total` null: no amount yet,
// equal parts without handles. `even`: equal parts, which always start from the top. `onMove`: the amount wanted for `from`, both parts as they were when the handle was taken; `onDone` after it.
export function SplitRing({ parts, even, total, caption, movable, snap, onMove, onDone }: {
  parts: readonly RingPart[]; even: boolean; total: number | null; caption: string; movable: boolean; snap: number;
  onMove: (from: string, to: string, wanted: number) => void; onDone: (commit: boolean) => void;
}) {
  const { t, formatAmount } = useI18n();
  const { colors } = useTheme();
  const scale = useTextScale();
  const haptic = useHaptics();
  const root = useRef<HTMLDivElement>(null);
  // Where the first part starts, in turns from the top: the first border moves too.
  const [turned, setTurned] = useState(0);
  const start = even ? 0 : turned;
  const drag = useRef<{ pointer: number; from: string; to: string; amount: number; angle: number; moved: number; start: number } | null>(null);
  const known = parts.reduce((sum, part) => sum + part.amount, 0);
  const whole = Math.max(total ?? 0, known);
  const shares = parts.map((part) => total === null && known === 0 ? 1 / parts.length : whole === 0 ? 0 : part.amount / whole);

  // The first part grew or shrank from its start: the ring turns by as much, so that the other borders stay where they are.
  const last = parts[parts.length - 1];
  const held = drag.current;
  const first = held !== null && parts[0]?.id === held.to && last?.id === held.from;
  const from = first && whole > 0 ? held.start + (last.amount - held.amount) / whole : start;

  // A tick of the vibration at each step, as on the other controls that are dragged.
  const shown = parts.map((part) => part.amount).join();
  const felt = useRef(shown);
  useEffect(() => { if (felt.current !== shown && drag.current) haptic(); felt.current = shown; }, [shown, haptic]);

  // Saving, or the amount gone, while a handle is held: its border goes back.
  useEffect(() => { if (!movable && drag.current) { drag.current = null; onDone(false); } }, [movable, onDone]);

  const angleOf = (event: PointerEvent) => {
    const box = root.current!.getBoundingClientRect();
    return Math.atan2(event.clientY - box.top - box.height / 2, event.clientX - box.left - box.width / 2) / turn;
  };
  const release = (event: PointerEvent, commit: boolean) => {
    if (drag.current?.pointer !== event.pointerId) return;
    if (commit) setTurned(from);
    drag.current = null;
    onDone(commit);
  };
  const key = (event: KeyboardEvent, one: RingPart, next: RingPart) => {
    const way = event.key === 'ArrowRight' || event.key === 'ArrowUp' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? -1 : 0;
    if (!way || drag.current) return;
    event.preventDefault();
    event.stopPropagation();
    setTurned(start);
    onMove(one.id, next.id, one.amount + way * snap);
    onDone(true);
  };

  const length = turn * radius;
  let at = from;
  const arcs = parts.map((part, index) => { const begin = at; at += shares[index]!; return { ...part, begin, share: shares[index]! }; });
  const amount = total === null ? null : formatAmount(total);
  // Inside the hole at any length and text size.
  const figure = amount === null ? 0 : Math.min(31, 250 / (amount.length * scale));
  return <div ref={root} style={{ position: 'relative', width: size, height: size, alignSelf: 'center', flexShrink: 0 }}>
    <svg aria-hidden width={size} height={size} style={{ display: 'block' }}>
      <circle cx={middle} cy={middle} r={radius} fill="none" stroke={colors.surfaceVariant} strokeWidth={stroke} />
      {arcs.filter((arc) => arc.share > 0).map((arc) => {
        const space = arc.share > 0.999 ? 0 : gap;
        const drawn = Math.max(1, arc.share * length - space);
        return <g key={arc.id} transform={`rotate(${arc.begin * 360 - 90} ${middle} ${middle})`}>
          <circle cx={middle} cy={middle} r={radius} fill="none" stroke={colors.background} strokeWidth={stroke + 2} strokeDasharray={`${arc.share * length} ${length}`} />
          <circle cx={middle} cy={middle} r={radius} fill="none" stroke={arc.color} strokeWidth={stroke} strokeDasharray={`${drawn} ${length}`} strokeDashoffset={-space / 2} />
        </g>;
      })}
    </svg>
    <View pointerEvents="none" style={styles.center}>
      {amount === null ? <Text variant="titleMedium">{t("Nessun importo")}</Text>
        : <Text numberOfLines={1} style={[styles.amount, { fontSize: figure, lineHeight: figure * 1.3 }]}>{amount}</Text>}
      <Text variant="bodySmall" numberOfLines={1} style={[styles.caption, { color: colors.onSurfaceVariant }]}>{caption}</Text>
    </View>
    {movable && arcs.length > 1 && arcs.map((next, index) => {
      // The border before `next`: clockwise it gives to the one before.
      const one = arcs[(index + arcs.length - 1) % arcs.length]!;
      const angle = next.begin * turn - turn / 4;
      return <div key={next.id} role="slider" tabIndex={0} aria-label={t("Quota di {p0}", { p0: one.name })} data-focus-ring="control"
        aria-valuemin={0} aria-valuemax={(one.amount + next.amount) / 100} aria-valuenow={one.amount / 100}
        aria-valuetext={`${one.name}: ${formatAmount(one.amount)}, ${next.name}: ${formatAmount(next.amount)}`}
        onKeyDown={(event) => key(event, one, next)}
        onPointerDown={(event) => {
          if (drag.current || event.button !== 0) return;
          event.stopPropagation();
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { pointer: event.pointerId, from: one.id, to: next.id, amount: one.amount, angle: angleOf(event), moved: 0, start };
        }}
        onPointerMove={(event) => {
          const now = drag.current;
          if (now?.pointer !== event.pointerId) return;
          event.stopPropagation();
          const angle = angleOf(event);
          // The short way round, so that passing the left side does not jump by a whole turn.
          now.moved += angle - now.angle - Math.round(angle - now.angle);
          now.angle = angle;
          onMove(now.from, now.to, now.amount + now.moved * whole);
        }}
        onPointerUp={(event) => release(event, true)} onPointerCancel={(event) => release(event, false)} onLostPointerCapture={(event) => release(event, true)}
        style={{ position: 'absolute', left: middle + radius * Math.cos(angle) - hit / 2, top: middle + radius * Math.sin(angle) - hit / 2, width: hit, height: hit, borderRadius: hit,
          display: 'flex', alignItems: 'center', justifyContent: 'center', touchAction: 'none', cursor: 'grab', WebkitTapHighlightColor: 'transparent' }}>
        <div aria-hidden style={{ width: grip, height: grip, boxSizing: 'border-box', borderRadius: grip, backgroundColor: colors.onSurface, border: `4px solid ${colors.background}` }} />
      </div>;
    })}
  </div>;
}

const styles = StyleSheet.create({
  center: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 40 },
  amount: { fontWeight: '600', fontVariant: ['tabular-nums'] },
  caption: { maxWidth: '100%' },
});
