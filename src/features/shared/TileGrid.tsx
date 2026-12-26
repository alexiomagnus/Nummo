import { Children, isValidElement, useLayoutEffect, useRef, type ComponentRef, type ReactNode } from 'react';
import { View } from 'react-native';
import { bezier } from '../../theme/motion';
import { springEasing } from '../../theme/themeTransition';
import { motion, spatialSpring } from '../../theme/tokens';
import { useReducedMotion } from '../../theme/useSizeClass';
import { personGrid } from './PersonTile';

type Tile = { node: HTMLElement; left: number; top: number; width: number; height: number };

// Tiles that come and go in a grid (26 December, on request): a new one grows in, a removed one shrinks away on a copy, and the others slide
// to their new place. Only transform and opacity; an interrupted move goes on from where it is. Every child is one
// element with a key.
// A component, not a hook of the form: the form's screen is a portal, whose content reaches the page after the form's own effects.
// Nothing at the opening, after a change of width, or with reduced motion.
export function TileGrid({ label, children }: { label: string; children: ReactNode }) {
  const keys = Children.toArray(children).flatMap((child) => isValidElement(child) ? [String(child.key)] : []);
  const grid = useRef<ComponentRef<typeof View>>(null);
  const before = useRef<{ width: number; tiles: Map<string, Tile> } | null>(null);
  const reduced = useReducedMotion();
  // At every render: an error line under a name also moves the tiles, and the next change starts from there.
  useLayoutEffect(() => {
    const host = grid.current as unknown as HTMLElement | null;
    if (!host || typeof host.animate !== 'function') return;
    const nodes = ([...host.children] as HTMLElement[]).filter((node) => node.dataset.leaving === undefined);
    // Offsets, not rectangles: they ignore the transforms of a running animation and the scroll.
    const tiles = new Map(keys.flatMap((key, index): [string, Tile][] => {
      const node = nodes[index];
      return node ? [[key, { node, left: node.offsetLeft, top: node.offsetTop, width: node.offsetWidth, height: node.offsetHeight }]] : [];
    }));
    const last = before.current;
    before.current = { width: host.clientWidth, tiles };
    if (!last || reduced || last.width !== host.clientWidth) return;
    if (last.tiles.size === tiles.size && keys.every((key) => last.tiles.has(key))) return;
    const spring = springEasing(spatialSpring);
    const settle = CSS.supports?.('animation-timing-function', 'linear(0, 1)') ? { duration: spring.duration, easing: spring.easing } : { duration: motion.long, easing: bezier(motion.enter) };
    for (const [key, tile] of tiles) {
      const from = last.tiles.get(key);
      if (!from) {
        tile.node.animate({ transform: ['scale(0.8)', 'none'] }, settle);
        tile.node.animate({ opacity: [0, 1] }, { duration: motion.short, easing: 'linear' });
        continue;
      }
      const now = new DOMMatrixReadOnly(getComputedStyle(tile.node).transform);
      const x = from.left - tile.left + now.m41;
      const y = from.top - tile.top + now.m42;
      if (Math.abs(x) < 1 && Math.abs(y) < 1) continue;
      tile.node.getAnimations().forEach((animation) => { if ((animation as { id?: string }).id === 'tile-move') animation.cancel(); });
      tile.node.animate({ transform: [`translate(${x}px, ${y}px)`, 'none'] }, { ...settle, id: 'tile-move' });
    }
    for (const [key, tile] of last.tiles) {
      if (tiles.has(key)) continue;
      const copy = tile.node.cloneNode(true) as HTMLElement;
      copy.dataset.leaving = 'true';
      copy.setAttribute('inert', '');
      copy.setAttribute('aria-hidden', 'true');
      Object.assign(copy.style, { position: 'absolute', left: `${tile.left}px`, top: `${tile.top}px`, width: `${tile.width}px`, height: `${tile.height}px`, pointerEvents: 'none' });
      host.appendChild(copy);
      const leaving = copy.animate({ transform: ['none', 'scale(0.8)'], opacity: [1, 0] }, { duration: motion.exit, easing: bezier(motion.easing), fill: 'forwards' });
      const remove = () => copy.remove();
      leaving.finished.then(remove, remove);
    }
  });
  return <View ref={grid} role="list" aria-label={label} style={personGrid}>{children}</View>;
}
