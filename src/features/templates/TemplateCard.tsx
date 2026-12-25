import { StyleSheet, View, type ViewStyle } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { templateRoute, templateTint, type TemplateRecord } from '../../domain/template';
import { useI18n } from '../../i18n/I18nProvider';
import { templateTints } from '../../theme/palette';
import { glassOf } from '../../theme/theme';
import { radius, spacing } from '../../theme/tokens';

// One template of the grid: a single button that opens its editor, with the pencil as its sign (25 December, on request: at first the
// card filled "Nuova spesa"). `active` false, the Template button of Nuova spesa being off: grey instead of its tint, still editable.
export function TemplateCard({ template, details, active, onEdit }: { template: TemplateRecord; details: string; active: boolean; onEdit: () => void }) {
  const { t, formatAmount } = useI18n();
  const theme = useTheme();
  const { colors } = theme;
  const tint = active ? templateTints[theme.dark ? 'dark' : 'light'][templateTint(template.id)] : { background: glassOf(colors).glassSolid, label: colors.onSurfaceVariant };
  const route = templateRoute(template.description);
  const amount = template.amount_minor === null ? null : formatAmount(template.amount_minor);
  const ink = { color: active ? colors.onSurface : colors.onSurfaceVariant };
  return (
    <View role="listitem" style={[styles.card, { backgroundColor: tint.background }]}>
      <StateLayerPressable layerColor={colors.onSurface} radius={radius.large} accessibilityRole="button" style={styles.press} onPress={onEdit}
        accessibilityLabel={[t("Modifica {p0}", { p0: template.description }), amount, details].filter(Boolean).join(', ')}>
        <Text variant="labelMedium" style={[styles.label, { color: tint.label }]}>{route?.label ?? ''}</Text>
        <View style={styles.bottom}>
          {route ? <Text variant="titleMedium" style={[styles.wrap, ink]}>{route.route}</Text>
            : <Text variant="titleMedium" numberOfLines={3} style={[styles.wrap, ink]}>{template.description}</Text>}
          {amount !== null && <Text style={[styles.amount, priceSize(amount), ink]}>{amount}</Text>}
          <Text variant="bodyMedium" style={[styles.wrap, { color: colors.onSurfaceVariant }]}>{details}</Text>
        </View>
        <View aria-hidden style={styles.pencil}><SvgIcon shape={iconShapes.pencil} size={20} color={tint.label} /></View>
      </StateLayerPressable>
    </View>
  );
}

// The last cell of the grid.
export function NewTemplateCard({ disabled, onPress }: { disabled: boolean; onPress: () => void }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  return (
    <View role="listitem" style={styles.cell}>
      <StateLayerPressable layerColor={colors.onSurface} radius={radius.large} accessibilityRole="button" accessibilityLabel={t("Nuovo template")} disabled={disabled}
        onPress={onPress} style={[styles.create, { borderColor: colors.outline }]}>
        <SvgIcon shape={iconShapes.plus} size={28} color={colors.primary} />
        <Text variant="titleMedium" style={[styles.createLabel, { color: colors.onSurface }]}>{t("Nuovo template")}</Text>
      </StateLayerPressable>
    </View>
  );
}

// 32 dp, less only when the figure would not fit the width of the card (`cqi`): a price is read on one line.
const priceSize = (amount: string) => ({ fontSize: `min(32px, ${(100 / (amount.length * 0.58)).toFixed(2)}cqi)` }) as object;

const cardHeight = 216;
const styles = StyleSheet.create({
  cell: { minWidth: 0 },
  card: { minWidth: 0, borderRadius: radius.large },
  press: { flexGrow: 1, minHeight: cardHeight, justifyContent: 'space-between', gap: spacing.md, padding: spacing.lg },
  // Beside the pencil.
  label: { textTransform: 'uppercase', letterSpacing: 0.8, fontWeight: '700', marginRight: spacing.xxl, overflowWrap: 'anywhere', hyphens: 'auto' } as object,
  bottom: { gap: spacing.xs, containerType: 'inline-size' } as unknown as ViewStyle,
  wrap: { overflowWrap: 'anywhere' } as object,
  amount: { fontWeight: '700', lineHeight: 40, letterSpacing: -0.5, overflowWrap: 'anywhere' } as object,
  pencil: { position: 'absolute', top: spacing.lg, right: spacing.lg },
  create: { flexGrow: 1, minHeight: cardHeight, alignItems: 'center', justifyContent: 'center', gap: spacing.sm, padding: spacing.lg, borderWidth: 2, borderStyle: 'dashed' },
  createLabel: { textAlign: 'center' },
});
