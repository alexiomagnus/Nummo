import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { StateLayerPressable } from './StateLayerPressable';
import { SvgIcon, iconShapes } from './SvgIcon';
import { bezier, choiceLabel, shapeMorph, transitions } from '../theme/motion';
import { springEasing } from '../theme/themeTransition';
import { glassSurface } from '../theme/theme';
import { motion, radius, spacing, spatialSpring } from '../theme/tokens';

const spring = springEasing(spatialSpring);
const tickMotion = [transitions([['transform', motion.long, motion.enter], ['opacity', motion.short]]),
  typeof CSS !== 'undefined' && CSS.supports?.('transition-timing-function', 'linear(0, 1)') && { transitionDuration: `${spring.duration}ms, ${motion.short}ms`, transitionTimingFunction: `${spring.easing}, ${bezier(motion.easing)}` } as object];

type Choice = { icon: string; title: string; line: string; disabled?: boolean };

// One of two kinds, as two cards side by side: each says what it means before it is chosen (a new group, 2 January 2027; the funds, the same
// day, on request, both chosen among six drawings). `second`: the card on the right is the chosen one.
export function KindCards({ label, choices, second, disabled, onChange }: { label: string; choices: readonly [Choice, Choice]; second: boolean; disabled: boolean; onChange: (second: boolean) => void }) {
  const { colors } = useTheme();
  return <View style={styles.cards} role="radiogroup" aria-label={label}>
    {choices.map(({ icon, title, line, disabled: unavailable }, index) => {
      const value = index === 1;
      const selected = value === second;
      const off = disabled || Boolean(unavailable);
      const color = selected ? colors.onPrimaryContainer : colors.onSurface;
      return <StateLayerPressable key={index} layerColor={color} radius={radius.group} accessibilityRole="radio" aria-checked={selected} aria-disabled={off} disabled={off}
        accessibilityLabel={`${title}. ${line}`} onPress={() => { if (!selected) onChange(value); }}
        style={[styles.card, glassSurface(colors), selected && { backgroundColor: colors.primaryContainer, borderColor: colors.primary }, shapeMorph]}>
        <SvgIcon shape={icon} size={24} color={selected ? colors.onPrimaryContainer : colors.primary} />
        <Text variant="titleMedium" style={[styles.title, { color }, choiceLabel]}>{title}</Text>
        <Text variant="bodyMedium" style={[{ color: selected ? colors.onPrimaryContainer : colors.onSurfaceVariant }, choiceLabel]}>{line}</Text>
        <View aria-hidden style={[styles.tick, { backgroundColor: colors.primary, opacity: selected ? 1 : 0, transform: [{ scale: selected ? 1 : 0.4 }] }, tickMotion]}>
          <SvgIcon shape={iconShapes.check} size={16} color={colors.onPrimary} />
        </View>
      </StateLayerPressable>;
    })}
  </View>;
}

const styles = StyleSheet.create({
  cards: { flexDirection: 'row', gap: spacing.md },
  card: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0, padding: spacing.lg, gap: spacing.xs },
  title: { marginTop: spacing.sm },
  tick: { position: 'absolute', top: spacing.md, right: spacing.md, width: 24, height: 24, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
});
