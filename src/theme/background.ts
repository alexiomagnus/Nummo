// The animation behind the glass (27 November, on request, after Morphe's «Animazione dello sfondo»): pure choices, the drawing is in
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
