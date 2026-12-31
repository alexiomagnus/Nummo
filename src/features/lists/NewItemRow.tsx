import { useEffect, useRef, useState, type ComponentRef, type RefObject } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { HelperText, Text, useTheme } from 'react-native-paper';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { useI18n } from '../../i18n/I18nProvider';
import { layout, radius, spacing } from '../../theme/tokens';
import { useSizeClass } from '../../theme/useSizeClass';
import { PriceChip } from './PriceChip';

const keyboardFirst = typeof window !== 'undefined' && window.matchMedia?.('(hover: hover) and (pointer: fine)').matches === true;

// The new product, written in a row like the others and already in its place, last of the group (31 December, chosen among six drawings: it
// replaces a field as wide as the page with a "+" beside it). Enter adds it and the row stays for the next one, as does the tick that
// appears once something is written. `price` null: a quick list, without prices. `onLeave`: the focus went elsewhere. `closes`: it goes away then.
export function NewItemRow({ row, name, price, error, autoFocus, closes, onName, onPrice, onAdd, onLeave }: {
  row: RefObject<ComponentRef<typeof View> | null>; name: string; price: string | null; error: string | null; autoFocus: boolean; closes: boolean;
  onName: (value: string) => void; onPrice: (value: string) => void; onAdd: () => void; onLeave: () => void;
}) {
  const { t, currencyUnit } = useI18n();
  const { colors, fonts } = useTheme();
  const size = useSizeClass();
  const [focused, setFocused] = useState(false);
  const leaving = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [hidden, setHidden] = useState(false);
  const pressedAt = useRef(-Infinity);
  const left = useRef(false);
  const leave = useRef(onLeave);
  leave.current = onLeave;
  const stay = () => { clearTimeout(leaving.current); left.current = false; setHidden(false); };
  // Left with nothing written it disappears at once (31 December, on request: 300 ms were seen), but its room goes only after the click
  // of the press that took the focus: closing before would move the rows under the finger. `limit`: a press that ends without a click.
  const blur = () => {
    setFocused(false);
    clearTimeout(leaving.current);
    leaving.current = setTimeout(() => {
      if (!document.hasFocus() || (row.current as unknown as HTMLElement | null)?.contains(document.activeElement)) return;
      if (performance.now() - pressedAt.current > pressTime) { leave.current(); return; }
      left.current = true;
      setHidden(true);
      leaving.current = setTimeout(() => { stay(); leave.current(); }, limit);
    }, 0);
  };
  useEffect(() => {
    const press = () => { pressedAt.current = performance.now(); };
    // After the handlers of the click: "+ Prodotto" takes the focus back, and the row stays.
    const click = () => {
      pressedAt.current = -Infinity;
      if (left.current) { clearTimeout(leaving.current); leaving.current = setTimeout(() => { stay(); leave.current(); }, 0); }
    };
    window.addEventListener('pointerdown', press, true);
    window.addEventListener('click', click, true);
    return () => { clearTimeout(leaving.current); window.removeEventListener('pointerdown', press, true); window.removeEventListener('click', click, true); };
  }, []);
  return (
    <View ref={row} onFocus={() => { stay(); setFocused(true); }} onBlur={blur}
      style={{ backgroundColor: colors.elevation.level3, borderColor: error ? colors.error : focused ? colors.primary : colors.outlineVariant, opacity: hidden && closes ? 0 : 1 }}>
      <View style={styles.row}>
        <View aria-hidden pointerEvents="none" style={styles.check}><View style={[styles.box, { borderColor: colors.onSurfaceVariant }]} /></View>
        <TextInput value={name} autoFocus={autoFocus} autoComplete="off" placeholder={t("Nuovo prodotto")} placeholderTextColor={colors.onSurfaceVariant}
          accessibilityLabel={t("Nome del prodotto da aggiungere")} aria-invalid={Boolean(error)} onChangeText={onName}
          onSubmitEditing={onAdd} blurOnSubmit={false} returnKeyType="done" enterKeyHint="done"
          style={[fonts.bodyLarge as object, styles.name, { color: colors.onSurface, caretColor: colors.primary } as object]} />
        {price !== null && <PriceChip value={price} error={false} label={t("Prezzo ({p0})", { p0: currencyUnit })} onChange={onPrice} onSubmit={onAdd} />}
        {name.trim() !== '' ? <StateLayerPressable layerColor={colors.onPrimary} radius={radius.tile} accessibilityRole="button" accessibilityLabel={t("Aggiungi")} onPress={onAdd} style={styles.add}>
          <View style={[styles.addBox, { backgroundColor: colors.primary }]}><SvgIcon shape={iconShapes.check} size={20} color={colors.onPrimary} /></View>
        </StateLayerPressable>
          : keyboardFirst && size !== 'compact' && <View aria-hidden pointerEvents="none" style={styles.hint}>
            <SvgIcon shape={iconShapes.enter} size={18} color={colors.onSurfaceVariant} /><Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{t("Invio")}</Text>
          </View>}
      </View>
      {error && <HelperText type="error" accessibilityRole="alert">{t(error)}</HelperText>}
    </View>
  );
}

// A tap or a click takes less than this from the press; without a click the row goes after `limit` (ms).
const pressTime = 700, limit = 300;

const styles = StyleSheet.create({
  // Same metrics as the rows of the products (ItemRow).
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 56 },
  check: { width: 52, alignItems: 'center' },
  box: { width: 20, height: 20, borderRadius: 4, borderWidth: 2, borderStyle: 'dashed' },
  name: { flex: 1, minWidth: 0, height: 56, paddingVertical: 0, paddingLeft: 0, paddingRight: spacing.sm, borderWidth: 0, backgroundColor: 'transparent', outlineStyle: 'none', textOverflow: 'ellipsis' } as object,
  // 48 to touch around a box of 36, which lines up with the price chip.
  add: { width: layout.minTouch, height: layout.minTouch, marginLeft: -spacing.sm, marginRight: spacing.xs, alignItems: 'center', justifyContent: 'center', borderRadius: radius.tile },
  addBox: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: radius.tile },
  hint: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingRight: spacing.lg },
});
