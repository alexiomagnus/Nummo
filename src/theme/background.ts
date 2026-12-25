// The animation behind the glass (27 November, on request, after Morphe's "Animazione dello sfondo"): pure choices, the drawing is in
// components/Orbs.tsx. `circles` is the first one (the large soft circles), `none` a plain background (the glass stays).
export const backgrounds = ['particles', 'rings', 'circles', 'space', 'snow', 'none'] as const;
export type Background = (typeof backgrounds)[number];
export const defaultBackground: Background = 'particles';
export const backgroundLabels: Record<Background, string> = {
  particles: 'Particelle', rings: 'Anelli', circles: 'Cerchi', space: 'Spazio', snow: 'Neve', none: 'Nessuna',
};

// `orbs` is the boolean of the first version: false = no animation.
export function parseBackground(value: unknown, legacyOrbs: unknown): Background {
  if (typeof value === 'string' && (backgrounds as readonly string[]).includes(value)) return value as Background;
  return legacyOrbs === false ? 'none' : defaultBackground;
}

export const backgroundIntensity = { min: 0, max: 100, step: 5, default: 40 } as const;

export function parseBackgroundIntensity(value: unknown): number {
  const { min, max, step, default: fallback } = backgroundIntensity;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) return fallback;
  return Math.round(value / step) * step;
}

// While a page enters (AppShell) the animated background holds still: its frames would compete with the new page's first paint
// and its entry animation (Pixel 8, 20 December: docs/avvio-prestazioni.md, "Cambio pagina"). Canvas (Orbs) and circles
// (`data-orb` in GlobalStyle) pause while the document carries the attribute. Each caller releases its own pause, once; the
// attribute goes when the last one is released, so overlapping entries never resume the background early.
export const backgroundPausedAttribute = 'data-background-paused';
type AttributeHost = { setAttribute(name: string, value: string): void; removeAttribute(name: string): void };
let backgroundPauses = 0;
export function pauseBackground(host: AttributeHost = document.documentElement): () => void {
  if (++backgroundPauses === 1) host.setAttribute(backgroundPausedAttribute, '');
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--backgroundPauses === 0) host.removeAttribute(backgroundPausedAttribute);
  };
}

// The canvas animations draw at most 30 frames a second: at the screen's own pace (120 Hz on a Pixel 8) they kept more than two cores busy at rest (audit of 24 December). With `idleStop` ("Ferma le animazioni dopo 15
// secondi", off by default from 25 December, on request) they also stop when nobody touches the app: `backgroundPace` = 1 while in use,
// then a short slowdown to 0 instead of a sudden stop; any of `backgroundUses` starts them again.
export const backgroundFrameMs = 1000 / 30;
export const idleAfterMs = 15_000;
const slowdownMs = 2_000;
export function backgroundPace(idleMs: number, idleStop: boolean): number {
  if (!idleStop) return 1;
  return Math.min(1, Math.max(0, 1 - (idleMs - idleAfterMs) / slowdownMs));
}
export const backgroundUses = ['pointerdown', 'pointermove', 'keydown', 'input', 'wheel', 'scroll'] as const;
// On the circles (CSS, GlobalStyle) while they are stopped for the same reason.
export const backgroundIdleAttribute = 'data-orbs-idle';
