import { useEffect, useId, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from 'react-native-paper';
import { backgroundPace, backgroundUses } from '../theme/background';
import { snowColors } from '../theme/tokens';
import { useReducedMotion } from '../theme/useSizeClass';
import { backgroundHeld, backgroundHoldAttributes, useBackgroundAnimation } from './Orbs';
import { snowHeight, snowLip, snowPaths } from './snowGeometry';

const growMs = 25_000;
// Half a pixel a second: ten small redraws a second are already smooth, and none once it is grown.
const stepMs = 100;

// Snow that settles on the top edge of a card while the background is "Neve" (25 December, on request). Put it beside the card, in a
// parent of the same size: the card clips its own content. It takes no room and no touches, starts from nothing each time its page
// opens, and grows only while the background moves; with reduced motion it is there from the start, still.
export function SnowPile({ radius }: { radius: number }) {
  const { kind, intensity, idleStop } = useBackgroundAnimation();
  return kind === 'snow' && intensity > 0 ? <Pile radius={radius} idleStop={idleStop} /> : null;
}

function Pile({ radius, idleStop }: { radius: number; idleStop: boolean }) {
  const { dark } = useTheme();
  const reduce = useReducedMotion();
  const svg = useRef<SVGSVGElement>(null);
  const body = useRef<SVGPathElement>(null);
  const crest = useRef<SVGPathElement>(null);
  const grown = useRef(0); // ms, kept when a preference changes
  const gradient = useId();
  const ink = dark ? snowColors.dark : snowColors.light;
  useEffect(() => {
    const node = svg.current;
    if (!node) return;
    const root = document.documentElement;
    let width = 0, last = 0, active = performance.now(), timer: ReturnType<typeof setTimeout> | null = null;
    const draw = () => {
      const left = reduce ? 0 : 1 - Math.min(1, grown.current / growMs);
      const paths = snowPaths(width, radius, 1 - left * left); // slower towards the end
      body.current?.setAttribute('d', paths.body);
      crest.current?.setAttribute('d', paths.crest);
    };
    const pace = (now: number) => document.hidden || backgroundHeld(root, true) ? 0 : backgroundPace(now - active, idleStop);
    const stop = () => { if (timer !== null) clearTimeout(timer); timer = null; };
    const tick = () => {
      timer = null;
      const now = performance.now(), speed = pace(now);
      if (speed === 0) return;
      grown.current += Math.min(now - last, stepMs * 2) * speed;
      last = now;
      draw();
      if (grown.current < growMs) timer = setTimeout(tick, stepMs);
    };
    const sync = () => {
      if (timer !== null || reduce || width === 0 || grown.current >= growMs || pace(performance.now()) === 0) return;
      last = performance.now();
      timer = setTimeout(tick, stepMs);
    };
    const onUse = () => { active = performance.now(); sync(); };
    // No width = the page is not shown (it stays mounted): the next time it starts again.
    const size = new ResizeObserver(() => {
      width = node.clientWidth;
      if (width === 0) { stop(); grown.current = 0; return; }
      draw();
      onUse();
    });
    size.observe(node);
    const holds = new MutationObserver(sync);
    if (!reduce) {
      holds.observe(root, { attributeFilter: [...backgroundHoldAttributes] });
      document.addEventListener('visibilitychange', onUse);
      if (idleStop) for (const type of backgroundUses) window.addEventListener(type, onUse, { capture: true, passive: true });
    }
    return () => {
      stop();
      size.disconnect();
      holds.disconnect();
      document.removeEventListener('visibilitychange', onUse);
      for (const type of backgroundUses) window.removeEventListener(type, onUse, { capture: true });
    };
  }, [radius, reduce, idleStop]);
  return (
    <View pointerEvents="none" aria-hidden style={styles.layer}>
      <svg ref={svg} data-snow-pile focusable="false" style={{ display: 'block', width: '100%', height: 1, overflow: 'visible', pointerEvents: 'none' }}>
        <defs>
          <linearGradient id={gradient} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={-snowHeight} y2={snowLip}>
            <stop offset="0" stopColor={ink.top} />
            <stop offset="1" stopColor={ink.base} />
          </linearGradient>
        </defs>
        <path ref={body} fill={`url(#${gradient})`} />
        <path ref={crest} fill="none" stroke={ink.outline} strokeWidth={1} strokeLinejoin="round" strokeLinecap="round" />
      </svg>
    </View>
  );
}

const styles = StyleSheet.create({ layer: { position: 'absolute', top: 0, left: 0, right: 0, height: 1 } });
