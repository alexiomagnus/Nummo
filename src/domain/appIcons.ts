// The launcher icons of the Android app (27 November 2026, on request, "Icona dell'app" in Impostazioni → Aspetto): the page only
// names and previews them, the app (NummoBridge.setAppIcon, one activity-alias per icon) switches them. `default` is the icon
// installed with the app (near-black, white "n"), `light` the same logo with the colours swapped, `original` the "Pixel art"
// receipt (PixelReceipt) that took the place of the first icon on 24 December: the id stays, it names the alias of installed apps. Colours as in android/app/src/main/res/values/colors.xml.
export const appIcons = ['default', 'light', 'original'] as const;
export type AppIcon = (typeof appIcons)[number];
export const appIconLabels: Record<AppIcon, string> = { default: 'Predefinita', light: 'Chiara', original: 'Pixel art' };
export const appIconColors: Record<Exclude<AppIcon, 'original'>, { background: string; foreground: string }> = {
  default: { background: '#171717', foreground: '#FAFAF7' },
  light: { background: '#FAFAF7', foreground: '#171717' },
};
export const parseAppIcon = (value: unknown): AppIcon | null =>
  typeof value === 'string' && (appIcons as readonly string[]).includes(value) ? (value as AppIcon) : null;
