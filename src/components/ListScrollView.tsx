import { useRef, useState, type ComponentProps } from 'react';
import { ScrollView, StyleSheet, View, type ScrollViewInstance, type ViewStyle } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { useI18n } from '../i18n/I18nProvider';
import { motion, radius, spacing } from '../theme/tokens';
import { useReducedMotion } from '../theme/useSizeClass';
import { StateLayerPressable } from './StateLayerPressable';
import { SvgIcon, iconShapes } from './SvgIcon';

type Props = Pick<ComponentProps<typeof ScrollView>, 'children' | 'contentContainerStyle'>;
const buttonHeight = 48;
const edgeTolerance = 2;

export function ListScrollView({ children, contentContainerStyle }: Props) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const scroller = useRef<ScrollViewInstance>(null);
  const previousOffset = useRef(0);
  const [areaHeight, setAreaHeight] = useState(0);
  const [content, setContent] = useState({ width: 0, height: 0 });
  const [direction, setDirection] = useState<'up' | 'down' | null>(null);
  // Measure against the entire area so the dock cannot make a short list qualify for a shortcut.
  const long = areaHeight > buttonHeight * 2 && content.height > areaHeight + buttonHeight;
  const up = direction === 'up';
  const label = up ? t("Torna all'inizio") : t("Vai alla fine");

  return <View style={styles.area} onLayout={({ nativeEvent }) => setAreaHeight(nativeEvent.layout.height)}>
    <ScrollView ref={scroller} contentContainerStyle={contentContainerStyle} scrollEventThrottle={32}
      onContentSizeChange={(width, height) => setContent({ width, height })}
      onScroll={({ nativeEvent: { contentOffset, contentSize, layoutMeasurement } }) => {
        const offset = Math.max(0, contentOffset.y);
        const previous = previousOffset.current;
        previousOffset.current = offset;
        if (!long) return;
        if (offset <= edgeTolerance) {
          if (previous > edgeTolerance) setDirection('down');
        } else if (contentSize.height - layoutMeasurement.height - offset <= edgeTolerance || offset < previous) {
          setDirection('up');
        } else if (offset > previous) {
          setDirection('down');
        }
      }}>
      {children}
    </ScrollView>
    {long && direction && <View style={[styles.dock, !reduced && styles.dockEnter, { width: content.width }]}>
      <StateLayerPressable accessibilityRole="button" accessibilityLabel={label}
        radius={radius.pill} layerColor={colors.onSecondaryContainer}
        style={[styles.button, { backgroundColor: colors.secondaryContainer }]}
        onPress={() => {
          if (up) scroller.current?.scrollTo({ y: 0, animated: !reduced });
          else scroller.current?.scrollToEnd({ animated: !reduced });
        }}>
        <Text variant="labelLarge" style={[styles.label, { color: colors.onSecondaryContainer }]}>{label}</Text>
        <SvgIcon shape={up ? iconShapes.chevronUp : iconShapes.chevronDown} size={24} color={colors.onSecondaryContainer} />
      </StateLayerPressable>
    </View>}
  </View>;
}

const styles = StyleSheet.create({
  area: { flex: 1, minHeight: 0 },
  dock: { alignSelf: 'flex-start', maxWidth: '100%', paddingTop: spacing.xs },
  dockEnter: {
    animationKeyframes: {
      from: { opacity: 0, transform: `translateY(${spacing.sm}px)` },
      to: { opacity: 1, transform: 'translateY(0)' },
    },
    animationDuration: `${motion.medium}ms`,
    animationTimingFunction: `cubic-bezier(${motion.enter.join(', ')})`,
    animationFillMode: 'backwards',
  } as ViewStyle,
  button: { minHeight: buttonHeight, maxWidth: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.xs },
  label: { flexShrink: 1 },
});
