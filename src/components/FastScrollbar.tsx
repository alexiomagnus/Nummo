import { createContext, useContext, useId, useLayoutEffect, useRef, type RefObject } from 'react';
import type { ScrollViewInstance } from 'react-native';
import { useTheme } from 'react-native-paper';
import { useI18n } from '../i18n/I18nProvider';
import { useHaptics } from './Haptics';
import { spacing } from '../theme/tokens';
import { scrollToRendered } from './scrollToRendered';

const FastScrollContext = createContext(false);
export const FastScrollProvider = FastScrollContext.Provider;
const thumbHeight = 48;
const railWidth = 7;
// Android app: a light tick each time the dragged thumb has moved this far (24 December, on request).
const tickEvery = 14;

type Props = {
  scroller: RefObject<ScrollViewInstance | null>;
  topInset?: number;
};

export function FastScrollbar(props: Props) {
  return useContext(FastScrollContext) ? <Scrollbar {...props} /> : null;
}

function Scrollbar({ scroller, topInset = 0 }: Props) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const haptic = useHaptics('tick');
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
    const previousId = node.id;
    if (!previousId) node.id = scrollId;
    handle.setAttribute('aria-controls', node.id);
    let max = 0;
    let travel = 0;
    let frame = 0;
    let dragFrame = 0;
    let dragRatio = 0;
    let drag: { id: number; grab: number; notch: number | null } | undefined;

    const position = () => {
      const ratio = max > 0 ? Math.max(0, Math.min(1, node.scrollTop / max)) : 0;
      handle.style.transform = `translateY(${travel * ratio}px)`;
      handle.setAttribute('aria-valuenow', String(Math.round(ratio * 100)));
    };
    const update = () => {
      frame = 0;
      const bounds = node.getBoundingClientRect();
      const parentBounds = parent.getBoundingClientRect();
      const height = bounds.height - topInset - spacing.sm * 2;
      max = Math.max(0, node.scrollHeight - node.clientHeight);
      const visible = height >= thumbHeight * 2 && max >= thumbHeight;
      rail.hidden = !visible;
      if (!visible) return;
      travel = height - thumbHeight;
      rail.style.top = `${bounds.top - parentBounds.top + topInset + spacing.sm}px`;
      rail.style.height = `${height}px`;
      position();
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    const down = (event: PointerEvent) => {
      if (drag || event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      const bounds = handle.getBoundingClientRect();
      drag = { id: event.pointerId, grab: (event.clientY - bounds.top) / bounds.height, notch: null };
      handle.setPointerCapture(event.pointerId);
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
    const stop = (event: PointerEvent) => { if (event.pointerId === drag?.id) drag = undefined; };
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
    node.addEventListener('scroll', schedule, { passive: true });
    handle.addEventListener('pointerdown', down);
    handle.addEventListener('pointermove', move);
    handle.addEventListener('lostpointercapture', stop);
    handle.addEventListener('keydown', key);
    return () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(dragFrame);
      observer.disconnect();
      node.removeEventListener('scroll', schedule);
      handle.removeEventListener('pointerdown', down);
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('lostpointercapture', stop);
      handle.removeEventListener('keydown', key);
      if (!previousId && node.id === scrollId) node.removeAttribute('id');
    };
  }, [scroller, scrollId, topInset, haptic]);

  return <div ref={track} hidden style={{ position: 'absolute', right: 0, width: 24, zIndex: 1, pointerEvents: 'none' }}>
    <div aria-hidden="true" style={{ position: 'absolute', insetBlock: 0, right: 0, width: railWidth, borderRadius: 99, backgroundColor: colors.onSurface, opacity: 0.12 }} />
    <div ref={thumb} tabIndex={0} role="scrollbar" aria-label={t("Scorrimento rapido")} aria-orientation="vertical"
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={0}
      style={{ position: 'absolute', insetInline: 0, top: 0, touchAction: 'none', pointerEvents: 'auto', cursor: 'grab', display: 'flex', justifyContent: 'flex-end', height: thumbHeight }}>
      <div aria-hidden="true" style={{ width: railWidth, height: '100%', borderRadius: 99, backgroundColor: colors.primary }} />
    </div>
  </div>;
}
