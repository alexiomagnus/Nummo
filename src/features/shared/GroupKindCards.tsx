import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { useI18n } from '../../i18n/I18nProvider';
import { bezier, choiceLabel, shapeMorph, transitions } from '../../theme/motion';
import { springEasing } from '../../theme/themeTransition';
import { glassSurface } from '../../theme/theme';
import { motion, radius, spacing, spatialSpring } from '../../theme/tokens';

const spring = springEasing(spatialSpring);
const tickMotion = [transitions([['transform', motion.long, motion.enter], ['opacity', motion.short]]),
  typeof CSS !== 'undefined' && CSS.supports?.('transition-timing-function', 'linear(0, 1)') && { transitionDuration: `${spring.duration}ms, ${motion.short}ms`, transitionTimingFunction: `${spring.easing}, ${bezier(motion.easing)}` } as object];

// What a new group is, as two cards side by side (2 January 2027, on request, chosen among six drawings; a switch before): each says what it
// means before it is chosen. `canSync` false: this archive cannot host one (Standard), and the card says why.
export function GroupKindCards({ synced, canSync, disabled, onChange }: { synced: boolean; canSync: boolean; disabled: boolean; onChange: (synced: boolean) => void }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const card = (value: boolean, icon: string, title: string, line: string, off: boolean) => {
    const selected = value === synced;
    const color = selected ? colors.onPrimaryContainer : colors.onSurface;
    return <StateLayerPressable layerColor={color} radius={radius.group} accessibilityRole="radio" aria-checked={selected} aria-disabled={off} disabled={off}
      accessibilityLabel={`${title}. ${line}`} onPress={() => { if (!selected) onChange(value); }}
      style={[styles.card, glassSurface(colors), selected && { backgroundColor: colors.primaryContainer, borderColor: colors.primary }, shapeMorph]}>
      <SvgIcon shape={icon} size={24} color={selected ? colors.onPrimaryContainer : colors.primary} />
      <Text variant="titleMedium" style={[styles.title, { color }, choiceLabel]}>{title}</Text>
      <Text variant="bodyMedium" style={[{ color: selected ? colors.onPrimaryContainer : colors.onSurfaceVariant }, choiceLabel]}>{line}</Text>
      <View aria-hidden style={[styles.tick, { backgroundColor: colors.primary, opacity: selected ? 1 : 0, transform: [{ scale: selected ? 1 : 0.4 }] }, tickMotion]}>
        <SvgIcon shape={iconShapes.check} size={16} color={colors.onPrimary} />
      </View>
    </StateLayerPressable>;
  };
  return <View style={styles.cards} role="radiogroup" aria-label={t("Tipo di gruppo")}>
    {card(false, iconShapes.smartphone, t("Personale"), t("Solo tu lo vedi e lo aggiorni."), disabled)}
    {card(true, iconShapes.cloud, t("Sincronizzato"), canSync ? t("Ognuno registra dal proprio dispositivo.") : t("Crearne uno richiede la modalità Avanzata."), disabled || !canSync)}
  </View>;
}

const styles = StyleSheet.create({
  cards: { flexDirection: 'row', gap: spacing.md },
  card: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0, padding: spacing.lg, gap: spacing.xs },
  title: { marginTop: spacing.sm },
  tick: { position: 'absolute', top: spacing.md, right: spacing.md, width: 24, height: 24, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
});
