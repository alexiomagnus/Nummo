import { useI18n } from '../../i18n/I18nProvider';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { HelperText, Text, TextInput, useTheme } from 'react-native-paper';
import { merchantPolicy, suggestMerchants, type RankedMerchant } from '../../domain/merchant';
import { clipToLength } from '../../domain/policy';
import { leadingIcon } from '../../components/FieldIcon';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { Reveal } from '../../components/Reveal';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { glassSurface } from '../../theme/theme';
import { inputOutline, radius, spacing } from '../../theme/tokens';
import { observeViewportShrink, revealFocusedField } from '../../theme/viewport';

type Props = {
  value: string;
  // Saved merchants, best first (rankMerchants): the suggestions follow this order.
  merchants: readonly RankedMerchant[];
  error?: string;
  disabled?: boolean;
  onChange: (value: string) => void;
};

// «Esercente»: free text, optional. While typing, the merchants already used that match are proposed below the field (most
// used and most recent first); picking one writes its saved name, ignoring them keeps what was typed. No catalogue, no
// confirmation: on save the text is matched to an existing merchant whatever its capitals, or becomes a new one.
// The list is a combobox listbox in the flow of the form (no overlay): the field keeps the focus and the keyboard while
// the list is open, arrows + Enter pick from the keyboard, Escape closes it.
export function MerchantField({ value, merchants, error, disabled, onChange }: Props) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const listId = `merchant-suggestions-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const listElement = useRef<HTMLElement | null>(null);
  const [focused, setFocused] = useState(false);
  // Closed after a pick or Escape, until the text changes again.
  const [dismissed, setDismissed] = useState(false);
  const [active, setActive] = useState(-1);
  const suggestions = useMemo(() => suggestMerchants(merchants, value), [merchants, value]);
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
  const pick = (merchant: RankedMerchant) => { onChange(merchant.name); setDismissed(true); };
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
  return (
    <View>
      <TextInput outlineStyle={inputOutline} label={t("Esercente")} value={value} mode="outlined" error={Boolean(error)}
        placeholder={t("Facoltativo, es. Supermercato")} left={leadingIcon(iconShapes.store)}
        onChangeText={(text) => { onChange(clipToLength(text, merchantPolicy.maxTypedLength)); setDismissed(false); }}
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} onKeyPress={onKeyPress}
        readOnly={disabled} aria-disabled={disabled} autoCapitalize="words" autoCorrect={false} autoComplete="off"
        accessibilityLabel={t("Esercente, facoltativo")}
        {...{ role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': open, 'aria-controls': open ? listId : undefined,
          'aria-activedescendant': open && active >= 0 ? optionId(active) : undefined }} />
      {error && <HelperText type="error" accessibilityRole="alert">{t(error)}</HelperText>}
      {open && (
        // A card of the glass language under the field (the lists of the app): each merchant with the store icon, the typed part in bold,
        // hairlines between the rows; it fades and slides in like the other panels that open on demand.
        <Reveal style={[styles.list, glassSurface(colors)]}>
          <View ref={listRef} nativeID={listId} {...({ role: 'listbox', 'aria-label': t("Esercenti già usati") } as object)}>
            {suggestions.map((merchant, index) => {
              const at = value.trim() ? merchant.name.toLocaleLowerCase().indexOf(value.trim().toLocaleLowerCase()) : -1;
              const ink = { color: index === active ? colors.onSecondaryContainer : colors.onSurface };
              return (
                <View key={merchant.id}>
                  {index > 0 && <View aria-hidden style={[styles.divider, { backgroundColor: colors.outlineVariant }]} />}
                  <StateLayerPressable nativeID={optionId(index)} layerColor={colors.onSurface} onPress={() => pick(merchant)}
                    role="option" aria-selected={index === active} tabIndex={-1}
                    style={[styles.option, index === active && { backgroundColor: colors.secondaryContainer }]}>
                    <SvgIcon shape={iconShapes.store} size={20} color={index === active ? colors.onSecondaryContainer : colors.onSurfaceVariant} />
                    <Text variant="bodyLarge" numberOfLines={1} style={[styles.name, ink]}>
                      {at < 0 ? merchant.name : <>{merchant.name.slice(0, at)}<Text style={styles.match}>{merchant.name.slice(at, at + value.trim().length)}</Text>{merchant.name.slice(at + value.trim().length)}</>}
                    </Text>
                  </StateLayerPressable>
                </View>
              );
            })}
          </View>
        </Reveal>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  // Like the anchored menus: rounded surface, rows edge to edge so the highlight covers the whole row.
  list: { marginTop: spacing.sm, borderRadius: radius.group, overflow: 'hidden' },
  option: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg },
  name: { flex: 1, minWidth: 0 },
  match: { fontWeight: '700' },
  divider: { height: StyleSheet.hairlineWidth, marginHorizontal: spacing.lg },
});
