// What an open overlay covers is out of reach for screen readers too (`inert`), not only for the finger: `aria-modal` alone left the page
// and the screens underneath in Android's accessibility tree (audit of 24 December).
//
// Every overlay is a portal layer, a sibling that comes after the app and after the overlays opened before it. Each open one covers
// the layers before its own and the app: all of it, or only the content panel for a screen from medium up, where the navigation and
// the top bar around it stay in use (ScreenLayer). `side`: only the panel beside the page; a screen there and one over the page leave each
// other in use. Messages (`data-notice`) are never covered.
import { pagePanel, sidePanel } from './sidePanel.ts';

export type CoverScope = 'app' | 'panel' | 'side';
type Entry = { node: HTMLElement; scope: CoverScope };

const open = new Set<Entry>();
// Only the elements made inert here: the ones that already were are left to their owner.
let covered = new Set<Element>();

export function coveredBy({ node, scope }: Entry, panels: readonly HTMLElement[], sides: readonly HTMLElement[] = [], others: Iterable<Entry> = []): Element[] {
  const app = panels[0];
  if (!app) return [];
  let layer: Element = node;
  while (layer.parentElement && !layer.parentElement.contains(app)) layer = layer.parentElement;
  if (!layer.parentElement || layer.contains(app)) return []; // not in a layer of its own
  const under: Element[] = [];
  const apart = scope === 'app' ? [] : [...others].filter((other) => other.scope !== 'app' && other.scope !== scope);
  for (let before = layer.previousElementSibling; before; before = before.previousElementSibling) {
    if (before.contains(app)) { if (scope === 'app') under.push(before); else under.push(...(scope === 'side' ? sides : panels)); }
    else if (!before.querySelector('[data-notice]') && !apart.some((other) => before.contains(other.node))) under.push(before);
  }
  return under;
}

function sync() {
  const panels = [...document.querySelectorAll<HTMLElement>(pagePanel)], sides = [...document.querySelectorAll<HTMLElement>(sidePanel)];
  const next = new Set([...open].flatMap((entry) => coveredBy(entry, panels, sides, open)));
  for (const element of covered) if (!next.has(element)) element.removeAttribute('inert');
  const mine = new Set<Element>();
  for (const element of next) {
    if (covered.has(element)) mine.add(element);
    else if (!element.hasAttribute('inert')) { element.setAttribute('inert', ''); mine.add(element); }
  }
  covered = mine;
}

// To be called once the focus is already inside the overlay (an element made inert loses it, and the keyboard with it), and released
// before the focus goes back.
export function coverBehind(node: HTMLElement, scope: CoverScope = 'app'): () => void {
  const entry = { node, scope };
  open.add(entry);
  sync();
  return () => { if (open.delete(entry)) sync(); };
}
