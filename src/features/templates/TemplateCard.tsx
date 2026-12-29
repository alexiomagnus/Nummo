import { StyleSheet, View, type ViewStyle } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { templateTint, type TemplateRecord } from '../../domain/template';
import { useI18n } from '../../i18n/I18nProvider';
import { templateTints } from '../../theme/palette';
import { dashedOutline, radius, spacing } from '../../theme/tokens';

// One template of the grid: a single button that opens its editor, with the pencil as its sign (25 December, on request: at first the
// card filled "Nuova spesa"). `compact`: the smaller card of wide windows. `chosen` (true or false): the same card as a choice in Nuova
// spesa, a check instead of the pencil on the one in use.
export function TemplateCard({ template, details, compact, chosen, onPress }: { template: TemplateRecord; details: string; compact: boolean; chosen?: boolean; onPress: () => void }) {
  const { t, formatAmount } = useI18n();
  const theme = useTheme();
  const { colors } = theme;
  const tint = templateTints[theme.dark ? 'dark' : 'light'][templateTint(template.id)];
  const amount = template.amount_minor === null ? null : formatAmount(template.amount_minor);
  const ink = { color: colors.onSurface };
  return (
    <View role="listitem" style={[styles.card, { backgroundColor: tint.background }]}>
      <StateLayerPressable layerColor={colors.onSurface} radius={radius.large} accessibilityRole="button" style={[styles.press, compact && styles.compact]} onPress={onPress} aria-pressed={chosen}
        accessibilityLabel={[chosen === undefined ? t("Modifica {p0}", { p0: template.description }) : template.description, amount, details].filter(Boolean).join(', ')}>
        <View style={styles.bottom}>
          <Text variant="titleMedium" numberOfLines={3} style={[styles.wrap, ink]}>{template.description}</Text>
          {amount !== null && <Text style={[styles.amount, priceSize(amount, compact ? 26 : 28), compact && styles.amountCompact, ink]}>{amount}</Text>}
          <Text variant="bodyMedium" style={[styles.wrap, { color: colors.onSurfaceVariant }]}>{details}</Text>
        </View>
        {chosen === undefined && <View aria-hidden style={styles.pencil}><SvgIcon shape={iconShapes.pencil} size={20} color={tint.label} /></View>}
        {chosen && <View aria-hidden style={[styles.check, { backgroundColor: colors.primary }]}><SvgIcon shape={iconShapes.check} size={20} color={colors.onPrimary} /></View>}
        {chosen && <View aria-hidden pointerEvents="none" style={[StyleSheet.absoluteFill, styles.ring, { borderColor: colors.primary }]} />}
      </StateLayerPressable>
    </View>
  );
}

// The last cell of the grid.
export function NewTemplateCard({ compact, disabled, onPress }: { compact: boolean; disabled: boolean; onPress: () => void }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  return (
    <View role="listitem" style={styles.cell}>
      <StateLayerPressable layerColor={colors.onSurface} radius={radius.large} accessibilityRole="button" accessibilityLabel={t("Nuovo template")} disabled={disabled}
        onPress={onPress} style={[styles.create, compact && styles.compact, { borderColor: colors.outline }]}>
        <SvgIcon shape={iconShapes.plus} size={28} color={colors.primary} />
        <Text variant="titleMedium" style={[styles.createLabel, { color: colors.onSurface }]}>{t("Nuovo template")}</Text>
      </StateLayerPressable>
    </View>
  );
}

// 28 dp (26 on the small card), less only when the figure would not fit the width of the card (`cqi`): a price is read on one line.
const priceSize = (amount: string, most: number) => ({ fontSize: `min(${most}px, ${(100 / (amount.length * 0.58)).toFixed(2)}cqi)` }) as object;

// 176 on a phone (29 December, on request; it was 216): room for a name on two lines below the pencil.
const cardHeight = 176;
const styles = StyleSheet.create({
  cell: { minWidth: 0 },
  card: { minWidth: 0, borderRadius: radius.large },
  // The texts sit at the foot, never as high as the pencil (20 dp).
  press: { flexGrow: 1, minHeight: cardHeight, justifyContent: 'flex-end', padding: spacing.lg, paddingTop: spacing.lg + 20 + spacing.md },
  bottom: { gap: spacing.xs, containerType: 'inline-size' } as unknown as ViewStyle,
  wrap: { overflowWrap: 'anywhere' } as object,
  amount: { fontWeight: '700', lineHeight: 36, letterSpacing: -0.5, overflowWrap: 'anywhere' } as object,
  pencil: { position: 'absolute', top: spacing.lg, right: spacing.lg },
  check: { position: 'absolute', top: spacing.md, right: spacing.md, width: 28, height: 28, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  ring: { borderWidth: 3, borderRadius: radius.large },
  create: { flexGrow: 1, minHeight: cardHeight, alignItems: 'center', justifyContent: 'center', gap: spacing.sm, padding: spacing.lg, ...dashedOutline },
  compact: { minHeight: 148 },
  amountCompact: { lineHeight: 32 },
  createLabel: { textAlign: 'center' },
});
