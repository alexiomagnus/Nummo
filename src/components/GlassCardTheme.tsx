import { useMemo, type ReactNode } from 'react';
import { ThemeProvider, useTheme } from 'react-native-paper';
import { glassOf } from '../theme/theme';

// Outlined buttons and switch rows take the card's fill for their background.
export function GlassCardTheme({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const { colors } = theme;
  const cardTheme = useMemo(() => ({ ...theme, colors: { ...colors, background: glassOf(colors).glassSolid } }), [theme, colors]);
  return <ThemeProvider theme={cardTheme}>{children}</ThemeProvider>;
}
