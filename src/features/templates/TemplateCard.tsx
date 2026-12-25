import { StyleSheet, View, type ViewStyle } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { templateTint, type TemplateRecord } from '../../domain/template';
import { useI18n } from '../../i18n/I18nProvider';
import { templateTints } from '../../theme/palette';
import { glassOf } from '../../theme/theme';
import { dashedOutline, radius, spacing } from '../../theme/tokens';

// One template of the grid: a single button that opens its editor, with the pencil as its sign (25 December, on request: at first the
// card filled "Nuova spesa"). `compact`: the smaller card of wide windows. `active` false, the Template button of Nuova spesa being off: grey instead of its tint, still editable.
export function TemplateCard({ template, details, active, compact, onEdit }: { template: TemplateRecord; details: string; active: boolean; compact: boolean; onEdit: () => void }) {
  const { t, formatAmount } = useI18n();
  const theme = useTheme();
  const { colors } = theme;
  const tint = active ? templateTints[theme.dark ? 'dark' : 'light'][templateTint(template.id)] : { background: glassOf(colors).glassSolid, label: colors.onSurfaceVariant };
  const amount = template.amount_minor === null ? null : formatAmount(template.amount_minor);
  const ink = { color: active ? colors.onSurface : colors.onSurfaceVariant };
  return (
    <View role="listitem" style={[styles.card, { backgroundColor: tint.background }]}>
      <StateLayerPressable layerColor={colors.onSurface} radius={radius.large} accessibilityRole="button" style={[styles.press, compact && styles.compact]} onPress={onEdit}
        accessibilityLabel={[t("Modifica {p0}", { p0: template.description }), amount, details].filter(Boolean).join(', ')}>
        <View style={styles.bottom}>
          <Text variant="titleMedium" numberOfLines={3} style={[styles.wrap, ink]}>{template.description}</Text>
          {amount !== null && <Text style={[styles.amount, priceSize(amount, compact ? 26 : 32), compact && styles.amountCompact, ink]}>{amount}</Text>}
          <Text variant="bodyMedium" style={[styles.wrap, { color: colors.onSurfaceVariant }]}>{details}</Text>
        </View>
        <View aria-hidden style={styles.pencil}><SvgIcon shape={iconShapes.pencil} size={20} color={tint.label} /></View>
      </StateLayerPressable>
    </View>
  );
}

// The last cell of the grid, grey like the others when `active` is false (still pressable).
export function NewTemplateCard({ active, compact, disabled, onPress }: { active: boolean; compact: boolean; disabled: boolean; onPress: () => void }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  return (
    <View role="listitem" style={styles.cell}>
      <StateLayerPressable layerColor={colors.onSurface} radius={radius.large} accessibilityRole="button" accessibilityLabel={t("Nuovo template")} disabled={disabled}
        onPress={onPress} style={[styles.create, compact && styles.compact, { borderColor: colors.outline }]}>
        <SvgIcon shape={iconShapes.plus} size={28} color={active ? colors.primary : colors.onSurfaceVariant} />
        <Text variant="titleMedium" style={[styles.createLabel, { color: active ? colors.onSurface : colors.onSurfaceVariant }]}>{t("Nuovo template")}</Text>
      </StateLayerPressable>
    </View>
  );
}

// 32 dp (26 on the small card), less only when the figure would not fit the width of the card (`cqi`): a price is read on one line.
const priceSize = (amount: string, most: number) => ({ fontSize: `min(${most}px, ${(100 / (amount.length * 0.58)).toFixed(2)}cqi)` }) as object;

const cardHeight = 216;
const styles = StyleSheet.create({
  cell: { minWidth: 0 },
  card: { minWidth: 0, borderRadius: radius.large },
  // The texts sit at the foot, never as high as the pencil (20 dp).
  press: { flexGrow: 1, minHeight: cardHeight, justifyContent: 'flex-end', padding: spacing.lg, paddingTop: spacing.lg + 20 + spacing.md },
  bottom: { gap: spacing.xs, containerType: 'inline-size' } as unknown as ViewStyle,
  wrap: { overflowWrap: 'anywhere' } as object,
  amount: { fontWeight: '700', lineHeight: 40, letterSpacing: -0.5, overflowWrap: 'anywhere' } as object,
  pencil: { position: 'absolute', top: spacing.lg, right: spacing.lg },
  create: { flexGrow: 1, minHeight: cardHeight, alignItems: 'center', justifyContent: 'center', gap: spacing.sm, padding: spacing.lg, ...dashedOutline },
  compact: { minHeight: 148 },
  amountCompact: { lineHeight: 32 },
  createLabel: { textAlign: 'center' },
});
