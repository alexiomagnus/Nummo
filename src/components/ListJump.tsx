import { createContext, useContext, useLayoutEffect, useState, type RefObject } from 'react';
import { StyleSheet, View, type DimensionValue, type ScrollViewInstance, type ViewStyle } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { useI18n } from '../i18n/I18nProvider';
import { motion, radius, spacing } from '../theme/tokens';
import { useReducedMotion } from '../theme/useSizeClass';
import { StateLayerPressable } from './StateLayerPressable';
import { SvgIcon, iconShapes } from './SvgIcon';

const buttonHeight = 48;
const clearanceProperty = '--nummo-list-jump-clearance';
const clearance = buttonHeight + spacing.md;
const edgeTolerance = 2;
export const listJumpRowCount = 10;
const thresholdAttribute = 'data-list-jump-threshold';
export const listJumpThresholdData = { listJumpThreshold: 'true' };
const ListJumpContext = createContext(true);
export const ListJumpProvider = ListJumpContext.Provider;

type Props = {
  scroller: RefObject<ScrollViewInstance | null>;
  bottom: DimensionValue;
  right?: number;
  afterRows?: boolean;
};

// End space keeps the last row reachable above the floating action. It exists only on long lists.
export function ListJumpClearance({ gap = 0 }: { gap?: number }) {
  const enabled = useContext(ListJumpContext);
  return enabled ? <View aria-hidden pointerEvents="none" style={[styles.clearance, { marginTop: -gap }]} /> : null;
}

export function ListJump(props: Props) {
  return useContext(ListJumpContext) ? <FloatingListJump {...props} /> : null;
}

function FloatingListJump({ scroller, bottom, right = spacing.md, afterRows = false }: Props) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const [direction, setDirection] = useState<'up' | 'down' | null>(null);

  useLayoutEffect(() => {
    const node: unknown = scroller.current?.getScrollableNode();
    if (!(node instanceof HTMLElement)) return;
    const content = node.firstElementChild;
    if (!(content instanceof HTMLElement)) return;

    let long = false;
    let previous = node.scrollTop;
    const threshold = () => content.querySelector<HTMLElement>(`[${thresholdAttribute}]`);
    const pastThreshold = (row: HTMLElement | null) => row !== null && row.getClientRects().length > 0 &&
      row.getBoundingClientRect().bottom <= node.getBoundingClientRect().top + (parseFloat(getComputedStyle(node).scrollPaddingTop) || 0) + edgeTolerance;
    const measure = () => {
      const naturalHeight = node.scrollHeight - (long ? clearance : 0);
      const nextLong = node.clientHeight > buttonHeight * 2 && naturalHeight > node.clientHeight + buttonHeight;
      const row = afterRows ? threshold() : null;
      const eligible = nextLong && (!afterRows || row !== null);
      if (afterRows && !pastThreshold(row)) setDirection(null);
      if (eligible === long) return;
      long = eligible;
      if (long) node.style.setProperty(clearanceProperty, `${clearance}px`);
      else {
        node.style.removeProperty(clearanceProperty);
        setDirection(null);
      }
    };
    const onScroll = () => {
      const offset = Math.max(0, node.scrollTop);
      if (long && offset !== previous) {
        if (offset <= edgeTolerance || (afterRows && !pastThreshold(threshold()))) setDirection(null);
        else if (node.scrollHeight - node.clientHeight - offset <= edgeTolerance || offset < previous) setDirection('up');
        else setDirection('down');
      }
      previous = offset;
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    observer.observe(content);
    const changes = afterRows ? new MutationObserver(measure) : null;
    changes?.observe(content, { childList: true, subtree: true, attributes: true, attributeFilter: [thresholdAttribute] });
    node.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      observer.disconnect();
      changes?.disconnect();
      node.removeEventListener('scroll', onScroll);
      node.style.removeProperty(clearanceProperty);
    };
  }, [scroller, afterRows]);

  if (!direction) return null;
  const up = direction === 'up';
  const label = up ? t("Torna all'inizio") : t("Vai alla fine");
  return <View pointerEvents="box-none" style={[styles.floating, !reduced && styles.enter, { bottom, right }]}>
    <StateLayerPressable accessibilityRole="button" accessibilityLabel={label}
      radius={radius.pill} layerColor={colors.onSecondaryContainer}
      style={[styles.button, { backgroundColor: colors.secondaryContainer }]}
      onPress={() => {
        if (up) scroller.current?.scrollTo({ y: 0, animated: !reduced });
        else scroller.current?.scrollToEnd({ animated: !reduced });
      }}>
      <Text variant="labelLarge" style={[styles.label, { color: colors.onSecondaryContainer }]}>{label}</Text>
      <SvgIcon shape={up ? iconShapes.chevronUp : iconShapes.chevronDown} size={20} color={colors.onSecondaryContainer} />
    </StateLayerPressable>
  </View>;
}

const styles = StyleSheet.create({
  clearance: { height: `var(${clearanceProperty}, 0px)` as DimensionValue, flexShrink: 0 },
  floating: { position: 'absolute', left: spacing.md, alignItems: 'flex-end' },
  enter: {
    animationKeyframes: {
      from: { opacity: 0, transform: `translateY(${spacing.lg}px) scale(0.96)` },
      to: { opacity: 1, transform: 'translateY(0) scale(1)' },
    },
    animationDuration: `${motion.long + motion.fade}ms`,
    animationTimingFunction: `cubic-bezier(${motion.easing.join(', ')})`,
    animationFillMode: 'backwards',
  } as ViewStyle,
  button: { minHeight: buttonHeight, maxWidth: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.xs, boxShadow: '0 3px 10px rgba(0, 0, 0, .24)' },
  label: { flexShrink: 1 },
});
