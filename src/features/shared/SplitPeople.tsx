import { StyleSheet, View } from 'react-native';
import { Text, useTheme, type MD3Theme } from 'react-native-paper';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { useI18n } from '../../i18n/I18nProvider';
import { useSizeClass } from '../../theme/useSizeClass';
import { PersonPicture } from './PersonTile';
import { dashedOutline, radius, spacing, stateOpacity } from '../../theme/tokens';

type MD3Colors = MD3Theme['colors'];
export type SplitPerson = Readonly<{ id: string; name: string; included: boolean; payer: boolean; amount: number | null }>;

// The owner, first of the group, has a colour of their own: the same on the icon and on the tile of the part (ShareTiles).
export const personColors = (colors: MD3Colors, index: number): readonly [string, string] =>
  index === 0 ? [colors.primaryContainer, colors.onPrimaryContainer] : [colors.secondaryContainer, colors.onSecondaryContainer];

// The people of a shared expense (26 December, chosen by the user among drawings): the icon is the only control, and each tap moves
// it on (tapPerson). The badge says the state, never the colour alone: the currency's sign paid, tick splits,
// cross left out. In words only for screen readers (26 December, on request: state and part under each name were too much).
// `parts`: the part under each name, where no table says it (Nuova spesa, 2 January 2027, on request).
export function SplitPeople({ people, hint, disabled, parts = false, onPress }: {
  people: readonly SplitPerson[]; hint: string; disabled: boolean; parts?: boolean; onPress: (id: string) => void;
}) {
  const { t, formatAmount, currencyUnit } = useI18n();
  const { colors } = useTheme();
  const roomy = useSizeClass() !== 'compact';
  const muted = { color: colors.onSurfaceVariant };
  return <View role="group" accessibilityLabel={t("Chi partecipa")} style={styles.root}>
    <Text variant="bodySmall" style={[styles.center, muted]}>{hint}</Text>
    <View style={styles.people}>
      {people.map(({ id, name, included, payer, amount }, index) => {
        const [fill, ink] = !included ? [colors.background, colors.onSurfaceVariant]
          : personColors(colors, index);
        const state = payer ? t("Ha pagato") : included ? t("Divide") : t("Non divide");
        const part = included ? (amount === null ? '' : formatAmount(amount)) : payer ? t("Non divide") : '';
        return <View key={id} style={[styles.person, roomy && styles.personRoomy]}>
          <View style={[styles.ring, { borderColor: payer ? colors.primary : 'transparent' }]}>
            <StateLayerPressable layerColor={colors.onSurface} radius={radius.pill} disabled={disabled} onPress={() => onPress(id)} style={disabled && styles.disabled}
              accessibilityRole="button" aria-disabled={disabled} accessibilityLabel={t("{p0}: {p1}. Premi per cambiare", { p0: name, p1: [state, part].filter(Boolean).join(', ') })}>
              <View style={[styles.face, roomy && styles.faceRoomy, { backgroundColor: fill, borderColor: included ? fill : colors.outline }, !included && styles.out]}>
                <View style={!included && styles.faded}><PersonPicture person={id} size={roomy ? 80 : 68}
                  initial={<Text style={[styles.initial, { color: ink }]}>{Array.from(name)[0]?.toLocaleUpperCase()}</Text>} /></View>
              </View>
            </StateLayerPressable>
            <View aria-hidden style={[styles.badge, { backgroundColor: payer ? colors.primary : included ? colors.surfaceVariant : colors.outline, borderColor: colors.background }]}>
              {payer ? <Text style={[styles.euro, { color: colors.onPrimary }, currencyUnit.length > 1 && styles.longUnit]}>{currencyUnit}</Text>
                : <SvgIcon shape={included ? iconShapes.check : iconShapes.close} size={17} color={included ? colors.onSurfaceVariant : colors.background} />}
            </View>
          </View>
          <Text variant="titleSmall" numberOfLines={1} style={styles.center}>{name}</Text>
          {parts && <Text aria-hidden variant="bodySmall" numberOfLines={1} style={[styles.center, styles.part, muted]}>{included ? (amount === null ? '–' : formatAmount(amount)) : t("Non divide")}</Text>}
        </View>;
      })}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  root: { gap: spacing.xl, paddingTop: spacing.xs, paddingBottom: spacing.md },
  people: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: spacing.sm, rowGap: spacing.md },
  // Three in a row from 320 px.
  person: { width: 84, alignItems: 'center' },
  personRoomy: { width: 104 },
  ring: { borderWidth: 3, borderRadius: radius.pill, padding: 3, marginBottom: spacing.md },
  faceRoomy: { width: 84, height: 84 },
  face: { width: 72, height: 72, borderWidth: 2, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  out: dashedOutline,
  faded: { opacity: 0.55 },
  initial: { fontSize: 28, lineHeight: 34, fontWeight: '700' },
  badge: { position: 'absolute', right: -2, bottom: -2, width: 30, height: 30, borderWidth: 2, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' },
  euro: { fontSize: 17, lineHeight: 22, fontWeight: '700' },
  longUnit: { fontSize: 11, lineHeight: 16 },
  center: { textAlign: 'center', maxWidth: '100%' },
  part: { fontVariant: ['tabular-nums'] },
  disabled: { opacity: stateOpacity.disabled },
});
