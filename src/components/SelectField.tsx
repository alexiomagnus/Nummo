import { useI18n } from '../i18n/I18nProvider';
import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { HelperText, Text, useTheme } from 'react-native-paper';
import { radius, spacing } from '../theme/tokens';
import { useSizeClass } from '../theme/useSizeClass';
import { AnchoredMenu, BottomSheet, type MenuAnchor } from './Overlay';
import { ChoiceScreen } from './ChoiceScreen';
import { FieldRow } from './FieldRow';
import { StateLayerPressable } from './StateLayerPressable';
import { SvgIcon, iconShapes } from './SvgIcon';

export type SelectOption<T extends string> = { value: T; label: string; icon?: ReactNode;
  // With `panel` (ChoiceScreen).
  trailing?: ReactNode; keywords?: string };
type Props<T extends string> = {
  label: string;
  options: readonly SelectOption<T>[];
  value: T | '';
  onChange: (value: T) => void;
  error?: string;
  disabled?: boolean;
  // The choices on a screen of their own (ChoiceScreen): on phones a panel with three positions opening in peek, from medium a screen
  // over the content panel instead of the menu under the field (user's requests, 24 November, for Categoria and Fondo).
  panel?: boolean;
  // With `panel`: opens to the full height on phones instead of in peek.
  whole?: boolean;
  // With `panel`: name of a search field above the choices.
  search?: string;
  // The name stays beside the choice, where two fields would look the same without it.
  keepLabel?: boolean;
  // Shown for the empty choice (the value '' or the one given as `emptyValue`), shorter than its name in the list.
  emptyLabel?: string;
  emptyValue?: T;
};

// Material 3 exposed dropdown on the shared row (FieldRow: name, choice, arrow). On phones the choices open in a modal
// bottom sheet (long lists, never over the navigation or the form's buttons); from medium width in a menu as wide as
// the field, below it or above when there is no room. The row is only the look: the surrounding
// button owns focus, press and accessibility; the overlay returns focus to it without scrolling.

export function SelectField<T extends string>({ label, options, value, onChange, error, disabled, panel = false, whole = false, search, keepLabel = false, emptyLabel, emptyValue }: Props<T>) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const compact = useSizeClass() === 'compact';
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<MenuAnchor>({ x: 0, y: 0, width: 0, height: 0 });
  const anchorRef = useRef<ComponentRef<typeof Pressable>>(null);
  const openMenu = () => {
    if (compact || panel) { setOpen(true); return; }
    anchorRef.current?.measureInWindow((x, y, width, height) => { setAnchor({ x, y, width, height }); setOpen(true); });
  };
  const closeMenu = () => setOpen(false);
  const current = options.find((option) => option.value === value);
  const empty = current !== undefined && (value === '' || value === emptyValue);
  const rows = options.map((option) => {
    const selected = option.value === value;
    return (
      <StateLayerPressable key={option.value} layerColor={colors.onSurface} accessibilityRole="menuitem" style={[styles.item, selected && { backgroundColor: colors.secondaryContainer }]}
        onPress={() => { closeMenu(); onChange(option.value); }} accessibilityLabel={`${option.label}${selected ? t(", selezionata") : ''}`}>
        {option.icon && <View style={styles.icon}>{option.icon}</View>}
        <Text variant="bodyLarge" numberOfLines={1} style={[styles.itemLabel, selected && { color: colors.onSecondaryContainer }]}>{option.label}</Text>
        <View style={styles.check}>{selected && <SvgIcon shape={iconShapes.check} size={20} color={colors.onSecondaryContainer} />}</View>
      </StateLayerPressable>
    );
  });
  // The announced name holds the text shown.
  const accessibilityLabel = `${label}${current ? `: ${empty && emptyLabel !== undefined ? emptyLabel : current.label}` : t(", obbligatoria, nessuna selezione")}`;
  return (
    <View>
      <Pressable ref={anchorRef} style={styles.anchor} disabled={disabled} onPress={openMenu}
        {...{ dataSet: { focusRing: 'field' } }}
        accessibilityRole="button" aria-haspopup="listbox" aria-expanded={open} aria-disabled={disabled} aria-invalid={Boolean(error)}
        accessibilityLabel={accessibilityLabel}>
        {/* `inert` excludes every descendant, including Paper surfaces that restore pointer events. */}
        <div inert>
          <FieldRow arrow chosen={!keepLabel && current !== undefined && !empty} label={label} error={Boolean(error)} disabled={disabled} icon={empty ? undefined : current?.icon}
            value={empty && emptyLabel !== undefined ? emptyLabel : current?.label ?? t("Scegli")} />
        </div>
      </Pressable>
      {panel
        ? open && <ChoiceScreen label={label} options={options} value={value} selectedSuffix={t(", selezionata")} onChoose={onChange} onClose={closeMenu} whole={whole} search={search} />
        : compact
        ? <BottomSheet visible={open} onDismiss={closeMenu} title={label}>{rows}</BottomSheet>
        : <AnchoredMenu visible={open} onDismiss={closeMenu} anchor={anchor} width={anchor.width} label={label} contentStyle={styles.menu}>{rows}</AnchoredMenu>}
      {error && <HelperText type="error" accessibilityRole="alert">{t(error)}</HelperText>}
    </View>
  );
}

const styles = StyleSheet.create({
  // The shared keyboard focus style colours the box.
  anchor: { borderRadius: radius.input },
  menu: { borderRadius: radius.card },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48, paddingHorizontal: spacing.lg },
  icon: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  itemLabel: { flex: 1 },
  check: { width: 20, height: 20 },
});
