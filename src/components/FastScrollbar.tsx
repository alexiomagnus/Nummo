import { createContext, useContext, useId, useLayoutEffect, useRef, type RefObject } from 'react';
import type { ScrollViewInstance } from 'react-native';
import { useTheme } from 'react-native-paper';
import { useI18n } from '../i18n/I18nProvider';
import { useHaptics } from './Haptics';
import { useOverlayMotion } from './Overlay';
import { spacing } from '../theme/tokens';
import { scrollToRendered } from './scrollToRendered';

const FastScrollContext = createContext(false);
export const FastScrollProvider = FastScrollContext.Provider;
const thumbHeight = 48;
const railWidth = 2;
const thumbWidth = 4;
// Soft states (24 December, on request): the bar fades in, the thumb is dimmer at rest, brightens while the page scrolls and
// widens gently under the finger; it goes back more slowly than it came.
const grabbedWidth = 7;
const restOpacity = 0.55;
const restDelay = 900;
const softIn = '240ms cubic-bezier(0.2, 0, 0, 1)';
const softOut = '480ms cubic-bezier(0.4, 0, 0.2, 1)';
// Gap between the bar and the edge of the page or screen. Pages have a 12 margin on phones: the bar stays 6 clear of the cards
// (24 December, on request: at 3 it seemed to touch them).
const edgeGap = 2;
// A page that only overflows by a few pixels gets no bar.
const minOverflow = 8;
// Android app: a very soft tick each time the dragged thumb has moved this far, unlike the single stronger press of the buttons
// (24 December, on request; every 8 it felt like a buzz).
const tickEvery = 20;

type Props = {
  scroller: RefObject<ScrollViewInstance | null>;
  // Room kept free at the bottom of the scroller (the system navigation bar), when nothing else reserves it.
  bottomInset?: number;
};

// Room covered by floating bars: the shell declares it as scroll padding on the page scroller (AppShell).
const covered = (value: string) => Number.parseFloat(value) || 0;

export function FastScrollbar(props: Props) {
  return useContext(FastScrollContext) ? <Scrollbar {...props} /> : null;
}

function Scrollbar({ scroller, bottomInset = 0 }: Props) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const haptic = useHaptics('tick');
  const animate = useOverlayMotion();
  const track = useRef<HTMLDivElement>(null);
  const thumb = useRef<HTMLDivElement>(null);
  const scrollId = useId();

  useLayoutEffect(() => {
    const node: unknown = scroller.current?.getScrollableNode();
    const rail = track.current;
    const handle = thumb.current;
    if (!(node instanceof HTMLElement) || !rail || !handle || !rail.parentElement) return;
    const parent = rail.parentElement;
    const content = node.firstElementChild;
    // Lists inside a screen have side margins: their bar still runs along the edge of the screen.
    const screen = node.closest('[data-screen-part="content"]');
    const previousId = node.id;
    if (!previousId) node.id = scrollId;
    handle.setAttribute('aria-controls', node.id);
    let max = 0;
    let travel = 0;
    let frame = 0;
    let dragFrame = 0;
    let dragRatio = 0;
    let drag: { id: number; grab: number; notch: number | null } | undefined;

    const mark = handle.firstElementChild as HTMLElement;
    let restTimer: ReturnType<typeof setTimeout> | undefined;
    const look = (state: 'rest' | 'active' | 'grabbed') => {
      const soft = !animate ? '0ms' : state === 'rest' || (state === 'active' && mark.style.width === `${grabbedWidth}px`) ? softOut : softIn;
      mark.style.transition = `width ${soft}, opacity ${soft}`;
      mark.style.width = `${state === 'grabbed' ? grabbedWidth : thumbWidth}px`;
      mark.style.opacity = String(state === 'rest' ? restOpacity : 1);
    };
    // Bright while something moves, then back to rest.
    const wake = () => {
      clearTimeout(restTimer);
      look(drag ? 'grabbed' : 'active');
      if (!drag) restTimer = setTimeout(() => look('rest'), restDelay);
    };

    const position = () => {
      const ratio = max > 0 ? Math.max(0, Math.min(1, node.scrollTop / max)) : 0;
      handle.style.transform = `translateY(${travel * ratio}px)`;
      handle.setAttribute('aria-valuenow', String(Math.round(ratio * 100)));
    };
    const update = () => {
      frame = 0;
      const bounds = node.getBoundingClientRect();
      const parentBounds = parent.getBoundingClientRect();
      const style = getComputedStyle(node);
      const top = covered(style.scrollPaddingTop) + spacing.sm;
      const height = bounds.height - top - Math.max(covered(style.scrollPaddingBottom), bottomInset) - spacing.sm;
      max = Math.max(0, node.scrollHeight - node.clientHeight);
      const visible = height >= thumbHeight * 2 && max >= minOverflow;
      const entering = visible && rail.hidden;
      rail.hidden = !visible;
      if (entering && animate) rail.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: 'ease-out' });
      if (!visible) return;
      travel = height - thumbHeight;
      rail.style.top = `${bounds.top - parentBounds.top + top}px`;
      rail.style.right = `${screen ? parentBounds.right - screen.getBoundingClientRect().right : 0}px`;
      rail.style.height = `${height}px`;
      position();
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    const scrolled = () => { schedule(); wake(); };
    const down = (event: PointerEvent) => {
      if (drag || event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      const bounds = handle.getBoundingClientRect();
      drag = { id: event.pointerId, grab: (event.clientY - bounds.top) / bounds.height, notch: null };
      handle.setPointerCapture(event.pointerId);
      wake();
    };
    const move = (event: PointerEvent) => {
      if (event.pointerId !== drag?.id || travel <= 0 || rail.hidden) return;
      event.stopPropagation();
      dragRatio = (event.clientY - rail.getBoundingClientRect().top - drag.grab * handle.getBoundingClientRect().height) / travel;
      if (!dragFrame) dragFrame = requestAnimationFrame(() => {
        dragFrame = 0;
        scrollToRendered(node, dragRatio >= 1 ? 'end' : Math.max(0, dragRatio) * max);
        max = Math.max(0, node.scrollHeight - node.clientHeight);
        position();
        const notch = Math.round((Math.max(0, Math.min(1, dragRatio)) * travel) / tickEvery);
        if (drag && notch !== drag.notch) { if (drag.notch !== null) haptic(); drag.notch = notch; }
      });
    };
    const stop = (event: PointerEvent) => { if (event.pointerId === drag?.id) { drag = undefined; wake(); } };
    const key = (event: KeyboardEvent) => {
      const targets: Record<string, number | 'start' | 'end'> = {
        Home: 'start', End: 'end', ArrowUp: node.scrollTop - 40, ArrowDown: node.scrollTop + 40,
        PageUp: node.scrollTop - node.clientHeight, PageDown: node.scrollTop + node.clientHeight,
      };
      if (!Object.hasOwn(targets, event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      cancelAnimationFrame(dragFrame);
      dragFrame = 0;
      scrollToRendered(node, targets[event.key]!);
      max = Math.max(0, node.scrollHeight - node.clientHeight);
      position();
    };

    update();
    const observer = new ResizeObserver(schedule);
    observer.observe(node);
    observer.observe(parent);
    if (content) observer.observe(content);
    node.addEventListener('scroll', scrolled, { passive: true });
    handle.addEventListener('pointerdown', down);
    handle.addEventListener('pointermove', move);
    handle.addEventListener('lostpointercapture', stop);
    handle.addEventListener('keydown', key);
    return () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(dragFrame);
      observer.disconnect();
      node.removeEventListener('scroll', scrolled);
      clearTimeout(restTimer);
      handle.removeEventListener('pointerdown', down);
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('lostpointercapture', stop);
      handle.removeEventListener('keydown', key);
      if (!previousId && node.id === scrollId) node.removeAttribute('id');
    };
  }, [scroller, scrollId, bottomInset, haptic, animate]);

  return <div ref={track} hidden style={{ position: 'absolute', right: 0, width: 24, zIndex: 1, pointerEvents: 'none' }}>
    <div aria-hidden="true" style={{ position: 'absolute', insetBlock: 0, right: edgeGap + (thumbWidth - railWidth) / 2, width: railWidth, borderRadius: 99, backgroundColor: colors.onSurface, opacity: 0.12 }} />
    <div ref={thumb} tabIndex={0} role="scrollbar" aria-label={t("Scorrimento rapido")} aria-orientation="vertical"
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={0}
      style={{ position: 'absolute', insetInline: 0, top: 0, touchAction: 'none', pointerEvents: 'auto', cursor: 'grab', display: 'flex', justifyContent: 'flex-end', paddingRight: edgeGap, boxSizing: 'border-box', height: thumbHeight }}>
      <div aria-hidden="true" style={{ width: thumbWidth, height: '100%', borderRadius: 99, opacity: restOpacity, backgroundColor: colors.primary }} />
    </div>
  </div>;
}
