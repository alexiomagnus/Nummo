import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { IconButton } from 'react-native-paper';
import { useOverlayMotion, usePresence } from '../../components/Overlay';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { useI18n } from '../../i18n/I18nProvider';
import type { StorageMode } from '../../services/storageMode';
import { fadeTransition } from '../../theme/motion';
import { motion, radius } from '../../theme/tokens';
import type { Preferences, StartPage } from '../settings/preferences';
import type { ProfileScope } from '../settings/ProfileImageCard';
import { StartupWorkspace } from '../workspace/Workspace';

// What the three screens below share: the theme button, the settings page and the mode switch.
export type ModeProps = {
  preferences: Preferences;
  onChangePreferences: (change: Partial<Preferences>) => void;
  themeToggle: ReactNode;
  // `profile`: the picture card's scope; omitted, the Standard mode has its own (`local`) and the other screens none.
  renderSettings: (onDone: () => void, archiveSections?: ReactNode, onResetArchive?: () => void, profile?: ProfileScope) => ReactNode;
  onChangeMode: (mode: StorageMode | null) => void;
};

export function SettingsButton({ onPress }: { onPress: () => void }) {
  const { t } = useI18n();
  return <IconButton style={styles.touch} accessibilityLabel={t('Impostazioni')}
    icon={({ size, color }) => <SvgIcon shape={iconShapes.settings} size={size} color={color} />} onPress={onPress} />;
}

// Covers the real screen until it is ready; decorative (hidden from assistive technology, not focusable). It appears at
// once and leaves with a short fade, so the form does not pop in (issue #5); with reduced motion it leaves at once.
export function StartupCover({ visible, start, lists, funds, topActions }: { visible: boolean; start: StartPage; lists: boolean; funds: boolean; topActions: ReactNode }) {
  const { mounted } = usePresence(visible, motion.short, useOverlayMotion());
  if (!mounted) return null;
  return (
    <View style={[StyleSheet.absoluteFill, styles.startup, fadeTransition, { opacity: visible ? 1 : 0 }]} pointerEvents={visible ? 'auto' : 'none'} aria-hidden>
      <div inert style={fillDiv}><StartupWorkspace start={start} lists={lists} funds={funds} topActions={topActions} /></div>
    </View>
  );
}

export const fillDiv = { display: 'flex', flexDirection: 'column', flex: '1 1 0%', minHeight: 0, minWidth: 0 } as const;

const styles = StyleSheet.create({
  startup: { flexDirection: 'column' },
  touch: { margin: 0, width: 48, height: 48, borderRadius: radius.pill },
});
