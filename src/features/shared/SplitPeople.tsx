import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { useI18n } from '../../i18n/I18nProvider';
import { radius, spacing, stateOpacity } from '../../theme/tokens';

export type SplitPerson = Readonly<{ id: string; name: string; included: boolean; payer: boolean; amount: number | null }>;

// The people of a shared expense (26 December, chosen by the user among ten drawings): a tap on the circle puts the person in or
// out of the equal parts, "Ha pagato" below says who paid. Without `onToggle` (custom amounts) the typed amount decides who is in.
export function SplitPeople({ people, disabled, onToggle, onPayer }: {
  people: readonly SplitPerson[]; disabled: boolean; onToggle?: (id: string) => void; onPayer: (id: string) => void;
}) {
  const { t, formatAmount } = useI18n();
  const { colors } = useTheme();
  const muted = { color: colors.onSurfaceVariant };
  return <View role="group" accessibilityLabel={t("Chi partecipa")} style={styles.people}>
    {people.map(({ id, name, included, payer, amount }, index) => {
      const [fill, ink] = !included ? [colors.background, colors.onSurfaceVariant]
        : index === 0 ? [colors.primaryContainer, colors.onPrimaryContainer] : [colors.secondaryContainer, colors.onSecondaryContainer];
      const face = <View style={[styles.face, { backgroundColor: fill, borderColor: included ? fill : colors.outline }]}>
        <Text style={[styles.initial, { color: ink }]}>{Array.from(name)[0]?.toLocaleUpperCase()}</Text>
      </View>;
      return <View key={id} style={styles.person}>
        <View style={[styles.ring, { borderColor: payer ? colors.primary : 'transparent' }]}>
          {onToggle ? <StateLayerPressable layerColor={colors.onSurface} radius={radius.pill} disabled={disabled} onPress={() => onToggle(id)}
            role="checkbox" aria-checked={included} aria-disabled={disabled} accessibilityLabel={t("{p0} partecipa", { p0: name })} style={disabled && styles.disabled}>{face}</StateLayerPressable> : face}
          {included && <View aria-hidden style={[styles.badge, { backgroundColor: colors.primary, borderColor: colors.background }]}><SvgIcon shape={iconShapes.check} size={14} color={colors.onPrimary} /></View>}
        </View>
        <Text variant="titleSmall" numberOfLines={1} style={styles.center}>{name}</Text>
        <Text variant="bodySmall" numberOfLines={1} style={[styles.center, muted]}>{!included ? t("Non partecipa") : amount === null ? ' ' : formatAmount(amount)}</Text>
        <StateLayerPressable layerColor={colors.onSurface} radius={radius.pill} disabled={disabled} onPress={() => onPayer(id)}
          style={[styles.payer, { borderColor: payer ? colors.primary : colors.outlineVariant, backgroundColor: payer ? colors.primary : colors.background }, disabled && styles.disabled]}
          role="radio" aria-checked={payer} aria-disabled={disabled} accessibilityLabel={t("{p0} ha pagato", { p0: name })}>
          <Text variant="labelMedium" numberOfLines={1} style={{ color: payer ? colors.onPrimary : colors.onSurfaceVariant }}>{t("Ha pagato")}</Text>
        </StateLayerPressable>
      </View>;
    })}
  </View>;
}

const styles = StyleSheet.create({
  people: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: spacing.sm, rowGap: spacing.md },
  // Three in a row from 320 px.
  person: { width: 84, alignItems: 'center' },
  ring: { borderWidth: 3, borderRadius: radius.pill, padding: 3, marginBottom: spacing.xs },
  face: { width: 64, height: 64, borderWidth: 1, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  initial: { fontSize: 24, lineHeight: 30, fontWeight: '700' },
  badge: { position: 'absolute', right: 0, bottom: 0, width: 24, height: 24, borderWidth: 2, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' },
  center: { textAlign: 'center', maxWidth: '100%' },
  payer: { minHeight: 40, width: '100%', marginTop: spacing.xs, borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: spacing.xs, alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: stateOpacity.disabled },
});
