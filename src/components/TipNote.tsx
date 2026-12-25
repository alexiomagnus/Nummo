import type { ComponentProps } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { useI18n } from '../i18n/I18nProvider';
import { layout, radius, spacing } from '../theme/tokens';
import { useSnackbar } from './SnackbarHost';
import { StateLayerPressable } from './StateLayerPressable';
import { SvgIcon, iconShapes } from './SvgIcon';
import { tipVisible, type TipId } from './tipIds';
import { useTips } from './Tips';

// A tip of a page (at the top of Categorie, at the foot of Fondi and Uscite): an icon and a line or two in the tonal colour. The cross
// hides it until "Ripristina suggerimenti" in Impostazioni; the message that follows can undo it at once.
export function TipNote({ id, icon, text }: { id: TipId; icon: ComponentProps<typeof SvgIcon>['shape']; text: string }) {
  const { t, language } = useI18n();
  const { colors } = useTheme();
  const { show, dismissed, setDismissed } = useTips();
  const notify = useSnackbar();
  if (!tipVisible(show, dismissed, id)) return null;
  const hide = () => {
    setDismissed(id, true);
    // Not `t("Annulla")`: in English that is "Cancel", the button of the dialogs.
    notify("Suggerimento nascosto", 'success', { label: language === 'en' ? 'Undo' : 'Annulla', onPress: () => setDismissed(id, false) });
  };
  return (
    <View role="note" style={[styles.root, { backgroundColor: colors.secondaryContainer }]}>
      <View aria-hidden style={styles.icon}><SvgIcon shape={icon} size={20} color={colors.onSecondaryContainer} /></View>
      <Text variant="bodyMedium" style={[styles.text, { color: colors.onSecondaryContainer }]}>{text}</Text>
      <StateLayerPressable layerColor={colors.onSecondaryContainer} radius={radius.pill} accessibilityRole="button" accessibilityLabel={t("Nascondi suggerimento")}
        onPress={hide} style={styles.close}>
        {/* A solid disc in the ink of the text: the bare cross was easy to miss (25 December, on request). */}
        <View style={[styles.disc, { backgroundColor: colors.onSecondaryContainer }]}><SvgIcon shape={iconShapes.close} size={20} color={colors.secondaryContainer} /></View>
      </StateLayerPressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderRadius: radius.card },
  icon: { flexShrink: 0 },
  text: { flex: 1, minWidth: 0 },
  // A full touch target without making the card taller or its margin wider.
  disc: { width: 32, height: 32, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  close: { width: layout.minTouch, height: layout.minTouch, margin: -spacing.sm, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
});
