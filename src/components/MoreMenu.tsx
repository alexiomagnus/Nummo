import { useRef, useState, type ComponentRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { useI18n } from '../i18n/I18nProvider';
import { layout, radius, spacing } from '../theme/tokens';
import { useSizeClass } from '../theme/useSizeClass';
import { AnchoredMenu, BottomSheet, type MenuAnchor } from './Overlay';
import { StateLayerPressable } from './StateLayerPressable';
import { SvgIcon, iconShapes } from './SvgIcon';

export type MoreAction = { icon: string; label: string; danger?: boolean; disabled?: boolean; onPress: () => void };

// The three dots of a page, for what is rarely needed: beside its button from medium, a sheet on phones.
// `label`: its name read aloud, where a page has more than one.
export function MoreMenu({ title, label, actions }: { title: string; label?: string; actions: readonly MoreAction[] }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const compact = useSizeClass() === 'compact';
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<MenuAnchor>({ x: 0, y: 0, width: 0, height: 0 });
  const button = useRef<ComponentRef<typeof View>>(null);
  const close = () => setOpen(false);
  const items = actions.map(({ icon, label, danger, disabled, onPress }) => <StateLayerPressable key={label} layerColor={danger ? colors.error : colors.onSurface} accessibilityRole="menuitem" accessibilityLabel={label}
    disabled={disabled} onPress={() => { close(); onPress(); }} style={styles.item}>
    <SvgIcon shape={icon} size={22} color={danger ? colors.error : colors.onSurfaceVariant} />
    <Text variant="bodyLarge" style={danger && { color: colors.error }}>{label}</Text>
  </StateLayerPressable>);
  return <>
    <View ref={button}>
      <StateLayerPressable layerColor={colors.onSurfaceVariant} radius={radius.pill} accessibilityRole="button" accessibilityLabel={label ?? t("Altre azioni")} aria-haspopup="menu" aria-expanded={open}
        onPress={() => button.current?.measureInWindow((x, y, width, height) => { setAnchor({ x, y, width, height }); setOpen(true); })} style={styles.more}>
        <SvgIcon shape={iconShapes.more} size={24} color={colors.onSurfaceVariant} />
      </StateLayerPressable>
    </View>
    {compact ? <BottomSheet visible={open} onDismiss={close} title={title}>{items}</BottomSheet>
      : <AnchoredMenu visible={open} onDismiss={close} anchor={anchor} align="end" label={label ?? t("Altre azioni")} contentStyle={styles.menu}>{items}</AnchoredMenu>}
  </>;
}

const styles = StyleSheet.create({
  more: { width: layout.minTouch, height: layout.minTouch, alignItems: 'center', justifyContent: 'center' },
  menu: { borderRadius: radius.card },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: layout.minTouch, paddingHorizontal: spacing.lg },
});
