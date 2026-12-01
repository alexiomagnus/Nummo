import { flushSync } from 'react-dom';

type PrepareWindow = (scrollTop: number) => (() => void) | undefined;
const windows = new WeakMap<HTMLElement, Set<PrepareWindow>>();

export function registerScrollWindow(scroller: HTMLElement, prepare: PrepareWindow): () => void {
  const listeners = windows.get(scroller) ?? new Set<PrepareWindow>();
  windows.set(scroller, listeners);
  listeners.add(prepare);
  return () => { listeners.delete(prepare); };
}

// Commit the destination and its rows in the same input task. The native scroll event arrives too late for a jump
// across spacers. An edge is resolved again after the new rows are measured, because those measurements can move it.
export function scrollToRendered(scroller: HTMLElement, target: number | 'start' | 'end'): void {
  const limit = () => Math.max(0, scroller.scrollHeight - scroller.clientHeight);
  const end = target === 'end';
  const top = end ? limit() : target === 'start' ? 0 : Math.max(0, Math.min(target, limit()));
  if (top === scroller.scrollTop) return;
  const commits = [...(windows.get(scroller) ?? [])].map((prepare) => prepare(top));
  if (commits.some(Boolean)) {
    flushSync(() => {
      for (const commit of commits) commit?.();
      scroller.scrollTop = top;
    });
  } else scroller.scrollTop = top;
  if (end) scroller.scrollTop = limit();
}
