import { useEffect } from 'react';
import { spacing } from './tokens';

// On a phone the graphics compile their shaders the first time a page is drawn while it moves: about 100 ms with nothing on screen moving, at
// the first visit of Uscite (Pixel 8, 29 December; docs/avvio-prestazioni.md, "Cambio pagina"). So a copy of each page marked with
// `warmPage` is drawn once beforehand, with the entrance's own movement, while the app is still: practically transparent, out of
// reach (`inert`), gone after `warmMs`. A copy, because the hidden page belongs to React and the user may open it meanwhile.
export const warmPage = (order: 0 | 1) => ({ dataSet: { warmPage: String(order) } }) as object;
const pages = 2, warmMs = 100, retryMs = 60, attempts = 60;
// A larger page would cost the still app more than the pause it avoids.
const maxNodes = 1500;

let ready = false;
// The first page was drawn: the entrance of a page visited for the first time has no pause to wait for (AppShell).
export const graphicsWarm = () => ready;

// The donut of Analisi measures its width before it draws (charts.tsx), so the hidden page has none, and its first frames stopped the page
// halfway through the entrance. A sample with the same parts: the arcs with their edge, under the dashed stroke that opens the ring. As
// large as the real one, because small shapes are drawn another way.
function donutSample(): HTMLElement {
  const outer = 136, inner = 104, middle = (outer + inner) / 2, around = 2 * Math.PI * middle;
  const colors = ['#b85cc4', '#7f9f00', '#3987e5'];
  const point = (radius: number, turn: number) => `${outer + radius * Math.sin(turn * 2 * Math.PI)} ${outer - radius * Math.cos(turn * 2 * Math.PI)}`;
  const arcs = colors.map((color, index) => {
    const [from, to] = [index / colors.length, (index + 1) / colors.length];
    return `<path fill="${color}" stroke="#808080" stroke-width="2" d="M ${point(outer, from)} A ${outer} ${outer} 0 0 1 ${point(outer, to)} L ${point(inner, to)} A ${inner} ${inner} 0 0 0 ${point(inner, from)} Z"/>`;
  });
  const sample = document.createElement('div');
  sample.style.cssText = 'position:absolute;top:0;left:0;opacity:0.5;transform:scale(0.98)';
  sample.innerHTML = `<svg width="${2 * outer}" height="${2 * outer}"><defs><mask id="warm-donut" maskUnits="userSpaceOnUse" x="0" y="0" width="${2 * outer}" height="${2 * outer}">`
    + `<circle cx="${outer}" cy="${outer}" r="${middle}" fill="none" stroke="#fff" stroke-width="${outer - inner + 8}" stroke-dasharray="${around}" stroke-dashoffset="${around * 0.4}" transform="rotate(-90 ${outer} ${outer})"/>`
    + `</mask></defs><g mask="url(#warm-donut)">${arcs.join('')}</g></svg>`;
  return sample;
}

function drawCopy(page: HTMLElement): () => void {
  const parent = page.parentElement;
  if (!parent) return () => undefined;
  const box = parent.getBoundingClientRect(), top = Math.max(0, box.top);
  const host = document.createElement('div');
  host.inert = true;
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = `position:fixed;overflow:hidden;pointer-events:none;opacity:0.01;left:${box.left}px;top:${top}px;width:${box.width}px;height:${Math.max(0, window.innerHeight - top)}px`;
  const copy = page.cloneNode(true) as HTMLElement;
  copy.style.removeProperty('display');
  copy.removeAttribute('data-warm-page');
  host.append(copy);
  if (page.dataset.warmPage === '1') host.append(donutSample());
  parent.append(host);
  host.animate?.([{ transform: `translateY(${spacing.xl}px) scale(0.97)` }, { transform: 'translateY(0) scale(1)' }], { duration: warmMs * 3 });
  return () => host.remove();
}

// `enabled`: the pages are being prepared, on a phone. Any touch ends it, and what is left waits for the next still moment.
export function usePageWarmup(enabled: boolean) {
  useEffect(() => {
    if (!enabled || ready || typeof document === 'undefined') return undefined;
    let order = 0, left = attempts, timer: ReturnType<typeof setTimeout> | undefined, remove: (() => void) | undefined;
    const stop = () => { clearTimeout(timer); remove?.(); remove = undefined; };
    const next = () => {
      if (order >= pages || left-- <= 0) return;
      const page = document.querySelector<HTMLElement>(`[data-warm-page="${order}"]`);
      // Not drawn yet, or the window is in the background.
      if (!page || document.hidden) { timer = setTimeout(next, retryMs); return; }
      // Already open, or too large: on to the next one.
      if (page.style.display !== 'none' || page.getElementsByTagName('*').length > maxNodes) { order += 1; next(); return; }
      remove = drawCopy(page);
      timer = setTimeout(() => { stop(); ready = true; order += 1; timer = setTimeout(next, retryMs); }, warmMs);
    };
    const touched = () => { stop(); timer = setTimeout(next, 1000); };
    timer = setTimeout(next, retryMs);
    window.addEventListener('pointerdown', touched, true);
    window.addEventListener('keydown', touched, true);
    return () => { stop(); window.removeEventListener('pointerdown', touched, true); window.removeEventListener('keydown', touched, true); };
  }, [enabled]);
}
