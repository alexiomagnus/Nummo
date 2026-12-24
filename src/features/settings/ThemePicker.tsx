import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { ChoiceChips } from '../../components/ChoiceChips';
import { iconShapes } from '../../components/SvgIcon';
import { useI18n } from '../../i18n/I18nProvider';
import { themeControl, themeFading } from '../../theme/themeTransition';
import type { Preferences } from './preferences';

type Mode = Preferences['theme'];
const themeOptions: { value: Mode; label: string; shape: string }[] = [
  { value: 'system', label: 'Sistema', shape: iconShapes.smartphone }, { value: 'light', label: 'Chiaro', shape: iconShapes.sun },
  { value: 'dark', label: 'Scuro', shape: iconShapes.moon },
];

// "Tema": the tile pressed is selected at once, on its own; the page follows a moment later (`themeSettle`) with its fade. `aim` lasts
// until the page has caught up, or a little longer when another control has changed the theme meanwhile. From the press to the end of the
// fade another tile is ignored (the keyboard still reaches them).
export function ThemePicker({ value, onChange }: { value: Mode; onChange: (theme: Mode) => void }) {
  const { t } = useI18n();
  const [aim, setAim] = useState<Mode | null>(null);
  useEffect(() => {
    if (aim === null) return undefined;
    if (aim === value) { setAim(null); return undefined; }
    const timer = setTimeout(() => setAim(null), 1500);
    return () => clearTimeout(timer);
  }, [aim, value]);
  return (
    <View {...themeControl}><ChoiceChips label={t("Tema")} options={themeOptions.map((entry) => ({ ...entry, label: t(entry.label) }))} value={aim ?? value}
      onChange={(theme) => { if (!theme || aim !== null || themeFading(document)) return; setAim(theme); onChange(theme); }} /></View>
  );
}
