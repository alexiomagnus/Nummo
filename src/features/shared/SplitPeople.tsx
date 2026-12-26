import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { useI18n } from '../../i18n/I18nProvider';
import { dashedOutline, radius, spacing, stateOpacity } from '../../theme/tokens';

export type SplitPerson = Readonly<{ id: string; name: string; included: boolean; payer: boolean; amount: number | null }>;

// The people of a shared expense (26 December, chosen by the user among drawings): the icon is the only control, and each tap moves
// it on (tapPerson). The badge and the words below say the state, never the colour alone: € paid, tick splits, cross left out.
export function SplitPeople({ people, hint, disabled, onPress }: {
  people: readonly SplitPerson[]; hint: string; disabled: boolean; onPress: (id: string) => void;
}) {
  const { t, formatAmount } = useI18n();
  const { colors } = useTheme();
  const muted = { color: colors.onSurfaceVariant };
  return <View role="group" accessibilityLabel={t("Chi partecipa")} style={styles.root}>
    <Text variant="bodySmall" style={[styles.center, muted]}>{hint}</Text>
    <View style={styles.people}>
      {people.map(({ id, name, included, payer, amount }, index) => {
        const [fill, ink] = !included ? [colors.background, colors.onSurfaceVariant]
          : index === 0 ? [colors.primaryContainer, colors.onPrimaryContainer] : [colors.secondaryContainer, colors.onSecondaryContainer];
        const state = payer ? t("Ha pagato") : included ? t("Divide") : t("Non divide");
        const part = included ? (amount === null ? '' : formatAmount(amount)) : payer ? t("Non divide") : '';
        return <View key={id} style={styles.person}>
          <View style={[styles.ring, { borderColor: payer ? colors.primary : 'transparent' }]}>
            <StateLayerPressable layerColor={colors.onSurface} radius={radius.pill} disabled={disabled} onPress={() => onPress(id)} style={disabled && styles.disabled}
              accessibilityRole="button" aria-disabled={disabled} accessibilityLabel={t("{p0}: {p1}. Premi per cambiare", { p0: name, p1: [state, part].filter(Boolean).join(', ') })}>
              <View style={[styles.face, { backgroundColor: fill, borderColor: included ? fill : colors.outline }, !included && styles.out]}>
                <Text style={[styles.initial, { color: ink }]}>{Array.from(name)[0]?.toLocaleUpperCase()}</Text>
              </View>
            </StateLayerPressable>
            <View aria-hidden style={[styles.badge, { backgroundColor: payer ? colors.primary : included ? colors.surfaceVariant : colors.outline, borderColor: colors.background }]}>
              {payer ? <Text style={[styles.euro, { color: colors.onPrimary }]}>€</Text>
                : <SvgIcon shape={included ? iconShapes.check : iconShapes.close} size={14} color={included ? colors.onSurfaceVariant : colors.background} />}
            </View>
          </View>
          <Text variant="titleSmall" numberOfLines={1} style={styles.center}>{name}</Text>
          <Text variant="bodySmall" numberOfLines={1} style={[styles.center, payer ? [styles.paid, { color: colors.primary }] : muted]}>{state}</Text>
          <Text variant="bodySmall" numberOfLines={1} style={[styles.center, muted]}>{part || ' '}</Text>
        </View>;
      })}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  root: { gap: spacing.sm },
  people: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: spacing.sm, rowGap: spacing.md },
  // Three in a row from 320 px.
  person: { width: 84, alignItems: 'center' },
  ring: { borderWidth: 3, borderRadius: radius.pill, padding: 3, marginBottom: spacing.xs },
  face: { width: 64, height: 64, borderWidth: 2, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  out: dashedOutline,
  initial: { fontSize: 24, lineHeight: 30, fontWeight: '700' },
  badge: { position: 'absolute', right: -2, bottom: -2, width: 26, height: 26, borderWidth: 2, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' },
  euro: { fontSize: 14, lineHeight: 18, fontWeight: '700' },
  paid: { fontWeight: '700' },
  center: { textAlign: 'center', maxWidth: '100%' },
  disabled: { opacity: stateOpacity.disabled },
});
