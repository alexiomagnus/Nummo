import { useI18n } from '../i18n/I18nProvider';
import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { layout, radius, spacing } from '../theme/tokens';
import { useSizeClass } from '../theme/useSizeClass';
import { AnchoredMenu, BottomSheet, type MenuAnchor } from './Overlay';
import { ActionRow, FilterRow } from './ActionList';
import { ChoiceScreen } from './ChoiceScreen';
import { StateLayerPressable } from './StateLayerPressable';
import { SvgIcon, iconShapes } from './SvgIcon';

// onLayout reports whole pixels: a label a fraction wider than the rounded measure would still be ellipsized.
const measureSlack = 2;

// Width of the browser's classic scrollbar (0 with overlay scrollbars): a long menu scrolls, and its scrollbar takes room
// from the rows, so it is added to the measured width. Measured once, lazily (never at import time).
let scrollbar: number | null = null;
function scrollbarWidth(): number {
  if (scrollbar !== null) return scrollbar;
  if (typeof document === 'undefined' || !document.body) return 0;
  const probe = document.createElement('div');
  probe.style.cssText = 'position:absolute;top:-9999px;width:100px;height:100px;overflow:scroll;';
  document.body.appendChild(probe);
  scrollbar = probe.offsetWidth - probe.clientWidth;
  probe.remove();
  return scrollbar;
}

// `icon`: optional decorative leading icon of the row (e.g. the fund avatar), in a fixed 24 dp slot.
export type MenuOption<T extends string> = { value: T; label: string; icon?: ReactNode };

type Props<T extends string> = {
  // Short caption ("Ordina", "Categoria") and the shape of its leading icon.
  label: string;
  icon: string;
  options: readonly MenuOption<T>[];
  value: T;
  onChange: (value: T) => void;
  style?: StyleProp<ViewStyle>;
  // The menu is exactly as wide as the field: long choices wrap on two lines (same 16 dp text as the other menus) instead of
  // widening the menu. Phones use a sheet, unchanged.
  matchFieldWidth?: boolean;
  // Larger text (bigger caption and value, 24 dp icons) in the standard field height for the filters that lead a page.
  large?: boolean;
  // Keep the leading icon on phones too (e.g. the fund avatar of "Fondo"); otherwise phones drop it to leave room for the value.
  iconOnPhones?: boolean;
  // The choices on a screen of their own (ChoiceScreen) at every size, instead of the sheet or the menu under the field (user's
  // request, 24 November, for the filters of Spese and Analisi).
  panel?: boolean;
  // With `panel`: opens to the full height on phones instead of in peek.
  whole?: boolean;
  // With `panel`: name of a search field above the choices.
  search?: string;
  // With `panel`: the trigger is a settings row (icon, title, the current choice below, chevron) in place of the outlined field, as in
  // Morphe's "Animazione dello sfondo" (28 November, on request). `icon` is the shape shown, usually the current choice's.
  // `beside`: from medium the choice is on the right instead of below. `empty`: said while there is no choice.
  // `changed` given: a row of "Filtri" (FilterRow), and whether it is away from its default.
  row?: { title: string; icon: string; useOptionIcon?: boolean; changed?: boolean; beside?: boolean; empty?: string };
  // Only with `row`.
  disabled?: boolean;
};


// Compact single-choice selector: a 50 dp field showing the caption and the current value. Used where chips would eat
// too much width (sort, filters). On phones the choices open in a modal bottom sheet, as in SelectField; from medium
// width in a Material 3 menu below the field (or above it when there is no room), which returns focus to the field.
export function MenuSelect<T extends string>({ label, icon, options, value, onChange, style, matchFieldWidth, large, iconOnPhones, panel = false, whole = false, search, row, disabled }: Props<T>) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const compact = useSizeClass() === 'compact';
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<MenuAnchor>({ x: 0, y: 0, width: 0, height: 0 });
  const anchorRef = useRef<ComponentRef<typeof View>>(null);
  const openMenu = () => {
    if (compact || panel) { setOpen(true); return; }
    anchorRef.current?.measureInWindow((x, y, width, height) => { setAnchor({ x, y, width, height }); setOpen(true); });
  };
  const closeMenu = () => setOpen(false);
  // Natural width of the widest row, measured off-screen while the menu is closed: the menu is at least as wide as the
  // field and grows to show whole labels ("Importo basso" next to a half-width field), within the viewport margins.
  const [contentWidth, setContentWidth] = useState(0);
  // On phones the leading icon is dropped to leave room for the value, unless `iconOnPhones`.
  const showIcon = !compact || iconOnPhones;
  // Phones with the icon in a half-width field (Periodo and Grafico of Analisi, user's request of 24 November): tighter padding and
  // gaps, so that "Ultimi 12 mesi" stays whole beside its icon at 360 px.
  const tight = compact && Boolean(iconOnPhones) && !large;
  const current = options.find((option) => option.value === value);
  const rows = options.map((option) => (
    <StateLayerPressable key={option.value} layerColor={colors.onSurface} accessibilityRole="menuitem" style={styles.item}
      onPress={() => { closeMenu(); onChange(option.value); }}
      accessibilityLabel={`${option.label}${option.value === value ? t(", selezionato") : ''}`}>
      {option.icon && <View style={styles.icon}>{option.icon}</View>}
      <Text variant="bodyLarge" numberOfLines={matchFieldWidth && !compact ? 2 : 1} style={styles.itemLabel}>{option.label}</Text>
      {/* Fixed slot on every row: the check always sits at the right edge, whatever the label length. */}
      <View style={styles.check}>{option.value === value && <SvgIcon shape={iconShapes.check} size={24} color={colors.onSurface} />}</View>
    </StateLayerPressable>
  ));
  return (
    <View style={style}>
      {row && panel ? row.changed !== undefined
        ? <FilterRow icon={row.icon} leading={row.useOptionIcon ? current?.icon : undefined} title={row.title} value={current?.label ?? ''} changed={row.changed} label={`${label}: ${current?.label ?? ''}`} onPress={openMenu} />
        : <ActionRow icon={row.icon} leading={row.useOptionIcon ? current?.icon : undefined} title={row.title} disabled={disabled}
          {...(row.beside && !compact ? { value: current?.label ?? row.empty } : { subtitle: current?.label ?? row.empty })} label={`${label}: ${current?.label ?? ''}`} onPress={openMenu} /> : <View ref={anchorRef}>
        <StateLayerPressable layerColor={colors.onSurface} radius={radius.input} accessibilityRole="button"
          aria-haspopup="menu" aria-expanded={open} accessibilityLabel={`${label}: ${current?.label ?? ''}`}
          onPress={openMenu} style={[styles.field, large && styles.fieldLarge, large && compact && styles.fieldLargeCompact, tight && styles.fieldTight, { borderColor: colors.outline, backgroundColor: colors.background }]}>
          {/* The chosen option's own icon when it has one (e.g. the fund avatar), otherwise the field's icon. */}
          {showIcon && <View style={[styles.fieldIcon, tight && styles.fieldIconTight]}>{current?.icon ?? <SvgIcon shape={icon} size={large ? 24 : 20} color={colors.onSurfaceVariant} />}</View>}
          <View style={styles.text}>
            <Text variant={large ? 'labelMedium' : 'labelSmall'} style={{ color: colors.onSurfaceVariant }}>{label}</Text>
            <Text variant={large ? 'bodyLarge' : 'bodyMedium'} numberOfLines={1}>{current?.label ?? ''}</Text>
          </View>
          <SvgIcon shape={iconShapes.chevronDown} size={large && !compact ? 24 : 20} color={colors.onSurfaceVariant} />
        </StateLayerPressable>
      </View>}
      {/* Measuring copy of the rows: same paddings, gap and check slot, no width limit; never visible nor focusable.
          The zero-size clipping box keeps it from widening the page (horizontal overflow) next to the right edge. */}
      <View aria-hidden pointerEvents="none" style={styles.measureBox}>
        <View style={styles.measure} onLayout={({ nativeEvent }) => setContentWidth(Math.ceil(nativeEvent.layout.width) + measureSlack + scrollbarWidth())}>
          {options.map((option) => (
            <View key={option.value} style={styles.item}>
              {option.icon && <View style={styles.icon} />}
              <Text variant="bodyLarge" style={styles.nowrap}>{option.label}</Text>
              <View style={styles.check} />
            </View>
          ))}
        </View>
      </View>
      {panel
        ? open && <ChoiceScreen label={label} options={options} value={value} selectedSuffix={t(", selezionato")} onChoose={onChange} onClose={closeMenu} whole={whole} search={search} />
        : compact
        ? <BottomSheet visible={open} onDismiss={closeMenu} title={label}>{rows}</BottomSheet>
        : <AnchoredMenu visible={open} onDismiss={closeMenu} anchor={anchor} width={matchFieldWidth ? anchor.width : Math.max(anchor.width, contentWidth)} label={label}>{rows}</AnchoredMenu>}
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    height: layout.fieldBoxHeight, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderWidth: 1,
    paddingHorizontal: spacing.md,
  },
  fieldLarge: { height: layout.fieldBoxHeight, paddingHorizontal: spacing.lg },
  // Phones: two large fields share a row, so the chevron and padding stay as in the standard field.
  fieldLargeCompact: { paddingHorizontal: spacing.md },
  fieldTight: { paddingHorizontal: spacing.sm, gap: spacing.xs },
  fieldIconTight: { width: 20, marginRight: 0 },
  text: { flex: 1, minWidth: 0 },
  // Rows fit the field width; long labels shrink while the check keeps its fixed slot.
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.xl, minHeight: 48, minWidth: 0, paddingHorizontal: spacing.lg },
  itemLabel: { flexGrow: 1, flexShrink: 1, flexBasis: 'auto' },
  check: { width: 24, height: 24 },
  // The row gap (xl) separates the label from the check; beside the icon the usual md.
  icon: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center', marginRight: spacing.md - spacing.xl },
  // 4 dp more than the row gap: 12 dp between the icon and the caption/value.
  fieldIcon: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center', marginRight: spacing.xs },
  // max-content: the rows keep their natural width instead of wrapping inside the (narrower) field container.
  measureBox: { position: 'absolute', left: 0, top: 0, width: 0, height: 0, overflow: 'hidden', opacity: 0 },
  // No numberOfLines here: RN Web line clamping understates the max-content width of the label.
  nowrap: { whiteSpace: 'nowrap' } as unknown as TextStyle,
  measure: { position: 'absolute', left: 0, top: 0, width: 'max-content', visibility: 'hidden' } as unknown as ViewStyle,
});
