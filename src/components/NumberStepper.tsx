import { useEffect, useRef, type ComponentRef } from 'react';
import { StyleSheet, TextInput, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from 'react-native-paper';
import { layout, radius } from '../theme/tokens';
import { StateLayerPressable } from './StateLayerPressable';
import { SvgIcon, iconShapes } from './SvgIcon';

// − [number] +, the number still typeable; leaving it empty or at 0 restores the minimum. The mouse wheel over the focused field steps
// too; the native listener is non-passive so the page does not scroll meanwhile. The box around it is the caller's.
export function NumberStepper({ value, min, max, label, lessLabel, moreLabel, error = false, disabled = false, onChange, onFocusChange, style }: {
  value: string; min: number; max: number; label: string; lessLabel: string; moreLabel: string; error?: boolean; disabled?: boolean;
  onChange: (value: string) => void; onFocusChange: (focused: boolean) => void; style?: StyleProp<ViewStyle>;
}) {
  const { colors, fonts } = useTheme();
  const number = /^\d+$/.test(value.trim()) ? Number(value) : 0;
  const step = (delta: number) => { if (!disabled) onChange(String(Math.min(max, Math.max(min, number + delta)))); };
  const root = useRef<ComponentRef<typeof View>>(null);
  const latest = useRef(step);
  latest.current = step;
  useEffect(() => {
    const node = root.current as unknown as HTMLElement | null;
    if (!node) return;
    const onWheel = (event: WheelEvent) => {
      if (!node.contains(document.activeElement) || event.deltaY === 0) return;
      event.preventDefault();
      latest.current(event.deltaY < 0 ? 1 : -1);
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return () => node.removeEventListener('wheel', onWheel);
  }, []);
  const button = (name: string, shape: string, off: boolean, delta: number) =>
    <StateLayerPressable layerColor={colors.onSurface} radius={radius.pill} disabled={off} onPress={() => step(delta)} accessibilityRole="button" accessibilityLabel={name} style={styles.step}>
      <SvgIcon shape={shape} size={20} color={off ? colors.onSurfaceDisabled : colors.onSurface} />
    </StateLayerPressable>;
  return <View ref={root} style={[styles.root, style]}>
    {button(lessLabel, iconShapes.minus, disabled || number <= min, -1)}
    <TextInput value={value} onChangeText={onChange} inputMode="numeric" maxLength={String(max).length} readOnly={disabled} aria-disabled={disabled} aria-invalid={error} accessibilityLabel={label}
      onFocus={() => onFocusChange(true)} onBlur={() => { onFocusChange(false); if (number < min) onChange(String(min)); }} style={[fonts.titleMedium as object, styles.input, { color: colors.onSurface }]} />
    {button(moreLabel, iconShapes.plus, disabled || number >= max, 1)}
  </View>;
}

const styles = StyleSheet.create({
  root: { flexDirection: 'row', alignItems: 'center' },
  step: { width: layout.minTouch, height: layout.minTouch, alignItems: 'center', justifyContent: 'center' },
  input: { width: 28, textAlign: 'center', fontSize: 18, lineHeight: 28, fontWeight: '600', fontVariant: ['tabular-nums'], padding: 0, borderWidth: 0, backgroundColor: 'transparent', outlineStyle: 'none' } as object,
});
