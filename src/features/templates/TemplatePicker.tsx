import { useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { Portal } from '../../components/Portal';
import { ScreenLayer } from '../../components/ScreenLayer';
import { ShortcutTile } from '../../components/ShortcutTile';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import type { Category } from '../../domain/category';
import type { TemplateRecord } from '../../domain/template';
import { useI18n } from '../../i18n/I18nProvider';
import { dashedOutline, layout, radius, spacing, stateOpacity } from '../../theme/tokens';
import { useSizeClass } from '../../theme/useSizeClass';
import { TemplateCard } from './TemplateCard';
import { templateGrid, useTemplateDetails } from './templateGrid';

type Props = {
  templates: readonly TemplateRecord[];
  categories: readonly Category[];
  // Every fund by ID, archived ones included.
  fundNames: ReadonlyMap<string, string>;
  // The template the form was filled from, '' for none.
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  // Little room: without the leading icon, and without the arrow when even that does not fit.
  plain?: boolean;
  chevron?: boolean;
  // Four shortcuts on a phone (ShortcutTile).
  tile?: boolean;
};

// "Template" of Nuova spesa (user's request, 21 November): a button beside "Scansiona acquisto" (or in its place when the
// scan is off), so that the form no longer pushes "Salva" under the navigation on phones. Outline, icons and label in the
// primary colour, unlike the grey-outlined fields and the tonal scan button, so it reads as something else: a shortcut that
// fills the form (not the tertiary container: in mono mode it is the neutral surface variant, which looks disabled). The
// button never changes once a template is chosen (user's request, 21 November): always the template icon and "Template";
// the choice shows in the filled fields and as the selected entry of the list.
export function TemplatePicker({ templates, categories, fundNames, value, onChange, disabled, style, plain = false, chevron = true, tile = false }: Props) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const color = colors.primary;
  const chosen = templates.find((item) => item.id === value);
  const label = `${t("Template")}${chosen ? `: ${chosen.description}` : ''}`;
  const choose = (id: string) => { setOpen(false); onChange(id); };
  return (
    <View style={style}>
      {tile ? <ShortcutTile tone="outlined" icon={iconShapes.template} label={t("Template")} dialog disabled={disabled} accessibilityLabel={label} onPress={() => setOpen(true)} />
        : <StateLayerPressable layerColor={colors.onSurface} radius={radius.pill} disabled={disabled} onPress={() => setOpen(true)}
        style={[styles.button, { borderColor: color, backgroundColor: colors.background }, plain && styles.plain, disabled && { opacity: stateOpacity.disabled }]}
        accessibilityRole="button" aria-haspopup="dialog" aria-disabled={disabled}
        accessibilityLabel={label}>
        {!plain && <View style={styles.lead}><SvgIcon shape={iconShapes.template} size={20} color={color} /></View>}
        <Text variant="labelLarge" numberOfLines={1} style={[styles.label, { color }]}>{t("Template")}</Text>
        {/* The arrow says it is a choice, not an action. */}
        {chevron && <SvgIcon shape={iconShapes.chevronDown} size={20} color={color} />}
      </StateLayerPressable>}
      {open && <TemplateChoice templates={templates} categories={categories} fundNames={fundNames} chosen={chosen?.id ?? ''} onChoose={choose} onClose={() => setOpen(false)} />}
    </View>
  );
}

// The cards of the page Templates (27 December, on request, chosen among six drawings; before, the rows of every other choice), then
// "Nessun template". A panel on phones, a screen over the content panel from medium.
function TemplateChoice({ templates, categories, fundNames, chosen, onChoose, onClose }: Pick<Props, 'templates' | 'categories' | 'fundNames'> & { chosen: string; onChoose: (id: string) => void; onClose: () => void }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const small = useSizeClass() !== 'compact';
  const detailsOf = useTemplateDetails(categories, fundNames);
  return <Portal><ScreenLayer label={t("Template")} title={t("Template")} backLabel={t("Indietro")} onBack={onClose} onEscape={onClose} detents="panel">
    <View role="list" aria-label={t("Templates")} style={[templateGrid.grid, small && templateGrid.wide]}>
      {templates.map((item) => <TemplateCard key={item.id} template={item} details={detailsOf(item)} compact={small} chosen={item.id === chosen} onPress={() => onChoose(item.id)} />)}
    </View>
    <StateLayerPressable layerColor={colors.onSurface} radius={radius.pill} accessibilityRole="button" onPress={() => onChoose('')} style={[styles.none, { borderColor: colors.outline }]}>
      <SvgIcon shape={iconShapes.close} size={20} color={colors.onSurfaceVariant} />
      <Text variant="titleMedium" style={{ color: colors.onSurfaceVariant }}>{t("Nessun template")}</Text>
    </StateLayerPressable>
  </ScreenLayer></Portal>;
}

const styles = StyleSheet.create({
  // As tall as "Scansiona acquisto", with the corner of every button.
  button: { minHeight: layout.minTouch, borderRadius: radius.pill, borderWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg },
  plain: { paddingHorizontal: spacing.sm, gap: spacing.xs },
  lead: { minWidth: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  label: { flexShrink: 1 },
  none: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, minHeight: 56, paddingHorizontal: spacing.lg, borderRadius: radius.pill, ...dashedOutline },
});
