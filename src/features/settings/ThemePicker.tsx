import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { ThemeProvider } from 'react-native-paper';
import { ChoiceChips } from '../../components/ChoiceChips';
import { iconShapes } from '../../components/SvgIcon';
import { useI18n } from '../../i18n/I18nProvider';
import { createTheme } from '../../theme/theme';
import { afterReveal, themeChoice, waveFade } from '../../theme/themeTransition';
import { useReducedMotion } from '../../theme/useSizeClass';
import type { Preferences } from './preferences';

type Mode = Preferences['theme'];
const themeOptions: { value: Mode; label: string; shape: string }[] = [
  { value: 'system', label: 'Sistema', shape: iconShapes.smartphone }, { value: 'light', label: 'Chiaro', shape: iconShapes.sun },
  { value: 'dark', label: 'Scuro', shape: iconShapes.moon },
];

// "Tema": the tiles are drawn in both looks, one over the other, and the tile pressed is selected at once in both. Only the look of the
// page is visible, except during a reveal: then the tiles stay live above the page and the same circle uncovers the new look
// (`liftChoice` in themeTransition.ts). `aim` lasts until the page has caught up.
export function ThemePicker({ preferences, dark, onChange }: { preferences: Preferences; dark: boolean; onChange: (theme: Mode) => void }) {
  const { t } = useI18n();
  const reducedMotion = useReducedMotion();
  const [aim, setAim] = useState<{ theme: Mode } | null>(null);
  useEffect(() => {
    if (!aim) return undefined;
    let cancel: (() => void) | undefined;
    // The circle may start a little later, after a wave has faded.
    const timer = setTimeout(() => { cancel = afterReveal(document, () => setAim(null)); }, waveFade + 60);
    return () => { clearTimeout(timer); cancel?.(); };
  }, [aim]);
  // The focus follows the look on the page, to the same tile: the next circle starts from it.
  const frame = useRef<ComponentRef<typeof View>>(null);
  useLayoutEffect(() => {
    const node = frame.current as unknown as HTMLElement | null;
    const focused = document.activeElement;
    const from = focused && node?.contains(focused) ? focused.closest('[data-theme-tiles]') : null;
    if (!node || !from || from.getAttribute('data-theme-tiles') === lookName(dark)) return;
    const index = [...from.querySelectorAll('[role="radio"]')].indexOf(focused!);
    node.querySelectorAll<HTMLElement>(`[data-theme-tiles="${lookName(dark)}"] [role="radio"]`)[index]?.focus({ preventScroll: true });
  }, [dark]);
  const { accent, colorMode, font, amoled } = preferences;
  const themes = useMemo(() => [false, true].map((look) => createTheme(look, reducedMotion, { accent, colorMode, font, amoled })), [reducedMotion, accent, colorMode, font, amoled]);
  return (
    <View ref={frame} {...themeChoice}>
      {[false, true].map((look, index) => (
        <View key={lookName(look)} {...{ dataSet: { themeTiles: lookName(look) } }} aria-hidden={look === dark ? undefined : true}
          style={[look && StyleSheet.absoluteFill, { visibility: look === dark ? 'visible' : 'hidden' } as object]}>
          <ThemeProvider theme={themes[index]!}>
            <ChoiceChips label={t("Tema")} options={themeOptions.map((entry) => ({ ...entry, label: t(entry.label) }))} value={aim?.theme ?? preferences.theme}
              onChange={(value) => { if (!value) return; setAim({ theme: value }); onChange(value); }} />
          </ThemeProvider>
        </View>
      ))}
    </View>
  );
}
const lookName = (dark: boolean) => dark ? 'dark' : 'light';
