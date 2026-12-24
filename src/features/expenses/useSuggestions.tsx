import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { Reveal } from '../../components/Reveal';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { SvgIcon } from '../../components/SvgIcon';
import { glassSurface } from '../../theme/theme';
import { radius, spacing } from '../../theme/tokens';
import { observeViewportShrink, revealFocusedField } from '../../theme/viewport';

export type Suggestion = Readonly<{ id: string; name: string }>;

// Suggestions under a text field ("Esercente", and "Descrizione" since 24 December): a listbox in the flow of the form (no
// overlay). The field keeps the focus and the keyboard while the list is open, arrows + Enter pick from the keyboard, Escape
// closes it. The caller spreads `input` on its field (calling `changed` on every edit) and places `list` below it.
export function useSuggestions({ value, suggestions, label, icon, disabled, onPick, style }: {
  value: string; suggestions: readonly Suggestion[]; label: string; icon: string; disabled?: boolean; onPick: (name: string) => void; style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const listId = `suggestions-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const listElement = useRef<HTMLElement | null>(null);
  const [focused, setFocused] = useState(false);
  // Closed after a pick or Escape, until the text changes again.
  const [dismissed, setDismissed] = useState(false);
  const [active, setActive] = useState(-1);
  const open = focused && !dismissed && !disabled && suggestions.length > 0;
  useEffect(() => { setActive(-1); }, [value, open]);
  const visibleOptionId = `${listId}-${Math.max(active, 0)}`;

  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    const reveal = () => {
      const list = listElement.current;
      const field = list?.ownerDocument.activeElement;
      const option = list?.ownerDocument.getElementById(visibleOptionId);
      if (!list || !field || field.getAttribute('aria-controls') !== listId || !option) return;
      // Reserve enough room below the focused field for the suggestion the user can select.
      const margin = option.getBoundingClientRect().bottom - field.getBoundingClientRect().bottom + spacing.sm * 2;
      revealFocusedField(list.ownerDocument, margin);
    };
    const frame = window.requestAnimationFrame(reveal);
    const stop = observeViewportShrink(window, reveal);
    return () => { window.cancelAnimationFrame(frame); stop(); };
  }, [listId, open, visibleOptionId]);

  // A press on a suggestion must not take the focus from the field (on phones it would close the keyboard first and
  // the list with it): the default of mousedown is what moves the focus.
  const listRef = useCallback((node: unknown) => {
    const element = node as HTMLElement | null;
    listElement.current = element;
    if (!element || typeof element.addEventListener !== 'function') return;
    element.addEventListener('mousedown', (event) => event.preventDefault());
  }, []);
  const pick = (item: Suggestion) => { onPick(item.name); setDismissed(true); };
  const onKeyPress = (event: { nativeEvent: { key: string }; preventDefault?: () => void }) => {
    const key = event.nativeEvent.key;
    if (!open) return;
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      event.preventDefault?.();
      setActive((index) => key === 'ArrowDown' ? (index + 1) % suggestions.length : (index <= 0 ? suggestions.length : index) - 1);
    } else if (key === 'Enter' && active >= 0) {
      event.preventDefault?.();
      pick(suggestions[active]!);
    } else if (key === 'Escape') {
      setDismissed(true);
    }
  };
  const optionId = (index: number) => `${listId}-${index}`;
  const list = open ? (
        // A card of the glass language under the field (the lists of the app): each suggestion with the icon, the typed part in bold,
        // hairlines between the rows; it fades and slides in like the other panels that open on demand.
        <Reveal style={[styles.list, glassSurface(colors), style]}>
          <View ref={listRef} nativeID={listId} {...({ role: 'listbox', 'aria-label': label } as object)}>
            {suggestions.map((item, index) => {
              const at = value.trim() ? item.name.toLocaleLowerCase().indexOf(value.trim().toLocaleLowerCase()) : -1;
              const ink = { color: index === active ? colors.onSecondaryContainer : colors.onSurface };
              return (
                <View key={item.id}>
                  {index > 0 && <View aria-hidden style={[styles.divider, { backgroundColor: colors.outlineVariant }]} />}
                  <StateLayerPressable nativeID={optionId(index)} layerColor={colors.onSurface} onPress={() => pick(item)}
                    role="option" aria-selected={index === active} tabIndex={-1}
                    style={[styles.option, index === active && { backgroundColor: colors.secondaryContainer }]}>
                    <SvgIcon shape={icon} size={20} color={index === active ? colors.onSecondaryContainer : colors.onSurfaceVariant} />
                    <Text variant="bodyLarge" numberOfLines={1} style={[styles.name, ink]}>
                      {at < 0 ? item.name : <>{item.name.slice(0, at)}<Text style={styles.match}>{item.name.slice(at, at + value.trim().length)}</Text>{item.name.slice(at + value.trim().length)}</>}
                    </Text>
                  </StateLayerPressable>
                </View>
              );
            })}
          </View>
        </Reveal>
  ) : null;
  return {
    open, list, changed: () => setDismissed(false), focus: () => setFocused(true), blur: () => setFocused(false), onKeyPress,
    aria: { 'aria-autocomplete': 'list', 'aria-controls': open ? listId : undefined, 'aria-activedescendant': open && active >= 0 ? optionId(active) : undefined } as object,
  };
}

const styles = StyleSheet.create({
  // Like the anchored menus: rounded surface, rows edge to edge so the highlight covers the whole row.
  list: { marginTop: spacing.sm, borderRadius: radius.group, overflow: 'hidden' },
  option: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg },
  name: { flex: 1, minWidth: 0 },
  match: { fontWeight: '700' },
  divider: { height: StyleSheet.hairlineWidth, marginHorizontal: spacing.lg },
});
