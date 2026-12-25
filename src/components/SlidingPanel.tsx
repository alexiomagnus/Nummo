import { useCallback, useEffect, useLayoutEffect, useRef, useState, startTransition, type ComponentRef, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { StyleSheet, View } from 'react-native';
import { bezier } from '../theme/motion';
import { motion } from '../theme/tokens';
import { useReducedMotion } from '../theme/useSizeClass';
import { gentle } from './Disclosure';
import { scrollBack, slideOffsets } from './slidingGeometry';
import { scrollAreaOf } from './windowing';

// A panel in a scrolling page that opens in height and pushes down what is below it ("Filtri"). Same look as `Disclosure` with `grow
// gentle`, for a page that is expensive to draw: there the height was animated, so the browser laid out and painted the whole page at
// every frame. Here the layout changes once and what moves is only transformed (docs/avvio-prestazioni.md, "Filtri e dettaglio").
// The parent must stack its children in a column without a gap around the panel.
// The closed panel is drawn, hidden, once the page has been still for this long: opening only shows it. New content waits the same.
const prepareMs = 600;

type Run = { moves: Animation[]; from: number; to: number };
const easing = bezier(gentle.easing);
const dom = (view: unknown) => view as HTMLElement | null;
const stop = (run: Run | null) => run?.moves.forEach((move) => move.cancel());
const progressOf = ({ moves, from, to }: Run) => from + (to - from) * (moves[0]?.effect?.getComputedTiming().progress ?? 1);

export function SlidingPanel({ open, children }: { open: boolean; children: ReactNode }) {
  const animate = !useReducedMotion();
  const clip = useRef<ComponentRef<typeof View>>(null);
  const content = useRef<ComponentRef<typeof View>>(null);
  // Closing, the panel keeps its place until the movement ends.
  const [held, setHeld] = useState(open);
  if (open && !held) setHeld(true);
  const live = open || held;
  // While closed the rows stay as they were, so typing in the search does not draw them; they are refreshed when the page is still.
  const drawn = useRef<ReactNode>(null);
  if (live) drawn.current = children;
  const [, refresh] = useState(0);
  useEffect(() => {
    if (live || drawn.current === children) return undefined;
    let idle = 0;
    const draw = () => { drawn.current = children; startTransition(() => refresh((count) => count + 1)); };
    const timer = setTimeout(() => { if (typeof requestIdleCallback === 'function') idle = requestIdleCallback(draw); else draw(); }, prepareMs);
    return () => { clearTimeout(timer); if (idle) cancelIdleCallback(idle); };
  }, [live, children]);

  const run = useRef<Run | null>(null);
  const was = useRef(open);
  const finish = useCallback((ended: Run) => {
    if (run.current !== ended) return;
    run.current = null;
    // The height goes in the same frame as the transforms that stood for it.
    if (ended.to === 0) flushSync(() => setHeld(false));
    stop(ended);
    const node = dom(clip.current);
    if (node) node.style.pointerEvents = '';
  }, []);
  useLayoutEffect(() => {
    const node = dom(clip.current), inner = dom(content.current);
    const changed = was.current !== open;
    was.current = open;
    if (!changed && run.current) return;
    const from = run.current ? progressOf(run.current) : open ? 0 : 1;
    const opacity = run.current && node ? Number(getComputedStyle(node).opacity) : from;
    stop(run.current); // before measuring: nothing is painted in between
    run.current = null;
    if (!changed || !animate || !node || !inner || typeof node.animate !== 'function') { if (!open) setHeld(false); return; }
    const height = node.offsetHeight, to = open ? 1 : 0;
    const scroller = scrollAreaOf(node, (element) => getComputedStyle(element).overflowY);
    const back = scroller ? scrollBack(scroller.scrollTop, scroller.scrollHeight, scroller.clientHeight, height) : 0;
    const [start, end] = [slideOffsets(from, height, back), slideOffsets(to, height, back)];
    const full = open ? gentle.enter : gentle.exit, share = Math.abs(to - from);
    const timing = { duration: full * share, easing, fill: 'both' } as const;
    const move = (element: Element, part: keyof typeof start) =>
      element.animate({ transform: [`translateY(${start[part]}px)`, `translateY(${end[part]}px)`] }, timing);
    const moves = [move(node, 'clip'), move(inner, 'content'), ...below(node, scroller).map((element) => move(element, 'below')),
      node.animate({ opacity: [opacity, to] }, { ...timing, duration: (open ? motion.long : motion.exit) * share })];
    const page = scroller?.firstElementChild;
    if (back > 0 && page) moves.push(move(page, 'page'));
    node.style.pointerEvents = 'none'; // the clip passes over the button that opened it
    const started: Run = { moves, from, to };
    run.current = started;
    void moves[0]!.finished.then(() => finish(started), () => { /* interrupted: the next run took over */ });
  }, [open, animate, finish]);
  // Unmounted, or the page is hidden: `open` decides again when it comes back.
  useLayoutEffect(() => () => {
    stop(run.current);
    run.current = null;
    const node = dom(clip.current);
    if (node) node.style.pointerEvents = '';
  }, []);

  return (
    <View ref={clip} {...{ inert: open ? undefined : true }} aria-hidden={open ? undefined : true} style={[styles.clip, !live && styles.closed]}>
      <View ref={content}>{drawn.current}</View>
    </View>
  );
}

// What the panel pushes down: the elements after it, and after each of its ancestors inside the scrolling area.
function below(node: HTMLElement, scroller: HTMLElement | null): Element[] {
  const found: Element[] = [];
  const bottom = node.getBoundingClientRect().bottom - 1;
  for (let element: HTMLElement | null = node; element && element !== scroller; element = element.parentElement) {
    for (let next = element.nextElementSibling; next; next = next.nextElementSibling) {
      if (next.getClientRects().length > 0 && next.getBoundingClientRect().top >= bottom) found.push(next);
    }
  }
  return found;
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  closed: { height: 0, visibility: 'hidden' } as object,
});
