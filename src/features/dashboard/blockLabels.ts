import { chartTextColors } from '../../theme/tokens.ts';

// Tile text follows the selected page theme, independently of the category fill.
export function blockLabelColors(dark: boolean, onSurface: string): { ink: string; layer: string } {
  return { ink: dark ? chartTextColors.light : onSurface,
    layer: dark ? chartTextColors.dark : chartTextColors.light };
}
