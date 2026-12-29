import { useContext, useState, type ReactNode } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { useI18n } from '../../i18n/I18nProvider';
import { personTints } from '../../theme/palette';
import { glassSurface } from '../../theme/theme';
import { ProfileAvatar } from '../settings/ProfileImageCard';
import { noProfileImage, type ProfileImage } from '../settings/profileImage';
import { profileAvatars, type ProfileAvatarId } from '../settings/profileAvatars';
import { PicturesContext } from './pictures';
import { dashedOutline, layout, radius, spacing } from '../../theme/tokens';

// The people of a group as tiles, two to a row on phones (26 December, on request, chosen among six drawings): the initial in a
// coloured circle and the name, written in the tile itself. The parent is a grid with `role="list"`.
export const personGrid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(152px, calc(50% - 6px)), 1fr))', gap: spacing.md } as object;

const initialOf = (name: string) => Array.from(name.trim())[0]?.toLocaleUpperCase('it') ?? '';

// The picture of a member of a synced group; `initial` without one, or when it does not load.
export function PersonPicture({ person, size, initial }: { person: string; size: number; initial: ReactNode }) {
  const picture = useContext(PicturesContext)?.get(person) ?? '';
  const avatar = picture.startsWith('avatar:') ? picture.slice(7) : null;
  const known = (profileAvatars as readonly (string | null)[]).includes(avatar);
  if (!picture || (avatar !== null && !known)) return initial;
  const image: ProfileImage = avatar !== null ? { kind: 'avatar', avatar: avatar as ProfileAvatarId } : picture.startsWith('data:') ? { kind: 'photo', photo: picture } : noProfileImage;
  return <ProfileAvatar image={image} size={size} googlePhoto={picture} fallback={initial} />;
}

// `small`: beside a name on one line (DebtCard). `person`: whose picture to show, in a synced group.
export function PersonCircle({ person, ...circle }: { person?: string; name: string; background: string; label: string; small?: boolean }) {
  return person === undefined ? <InitialCircle {...circle} /> : <PersonPicture person={person} size={circle.small ? 40 : 60} initial={<InitialCircle {...circle} />} />;
}

function InitialCircle({ name, background, label, small = false }: { name: string; background: string; label: string; small?: boolean }) {
  const { colors } = useTheme();
  const initial = initialOf(name);
  return <View aria-hidden style={[styles.circle, small && styles.smallCircle, { backgroundColor: initial ? background : colors.surfaceVariant }]}>
    {initial ? <Text style={[styles.initial, small && styles.smallInitial, { color: label }]}>{initial}</Text> : <SvgIcon shape={iconShapes.user} size={26} color={colors.onSurfaceVariant} />}
  </View>;
}

// The owner: always in the group, so without a field nor a cross.
export function OwnerTile() {
  const { t } = useI18n();
  const { colors } = useTheme();
  return <View role="listitem" style={[styles.tile, glassSurface(colors)]}>
    <PersonCircle name={t("Tu")} background={colors.primary} label={colors.onPrimary} />
    <View style={styles.name}><Text variant="titleMedium" style={styles.owner}>{t("Tu")}</Text></View>
  </View>;
}

export function PersonTile({ name, tint, number, error, disabled, autoFocus, onChange, onSubmit, onRemove }: {
  name: string; tint: number; number: number; error?: string; disabled: boolean; autoFocus: boolean;
  onChange: (name: string) => void; onSubmit: () => void;
  // Absent: a person who cannot be removed.
  onRemove?: () => void;
}) {
  const { t } = useI18n();
  const { colors, fonts } = useTheme();
  const [focused, setFocused] = useState(false);
  const { background, label } = personTints[tint % personTints.length]!;
  return <View role="listitem" style={[styles.tile, glassSurface(colors), (focused || error !== undefined) && { borderColor: error !== undefined ? colors.error : colors.primary }]}>
    <PersonCircle name={name} background={background} label={label} />
    <TextInput value={name} onChangeText={onChange} autoFocus={autoFocus} autoComplete="off" readOnly={disabled} aria-disabled={disabled} aria-invalid={error !== undefined}
      accessibilityLabel={t("Nome della persona {p0}", { p0: number })} placeholder={t("Nome")} placeholderTextColor={colors.onSurfaceVariant}
      onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} submitBehavior="submit" onSubmitEditing={onSubmit}
      style={[fonts.titleMedium as object, styles.name, styles.input, { color: colors.onSurface, caretColor: colors.primary } as object]} />
    {error !== undefined && <Text variant="bodySmall" accessibilityRole="alert" style={[styles.error, { color: colors.error }]}>{error}</Text>}
    {onRemove && <StateLayerPressable layerColor={colors.onSurface} radius={radius.pill} accessibilityRole="button" disabled={disabled} onPress={onRemove}
      accessibilityLabel={t("Togli {p0}", { p0: name || t("persona {p0}", { p0: number }) })} style={styles.remove}>
      <SvgIcon shape={iconShapes.close} size={20} color={colors.onSurfaceVariant} />
    </StateLayerPressable>}
  </View>;
}

// The last tile, dashed like the other cards that create something.
export function AddPersonTile({ disabled, onPress }: { disabled: boolean; onPress: () => void }): ReactNode {
  const { t } = useI18n();
  const { colors } = useTheme();
  return <View role="listitem" style={styles.cell}>
    <StateLayerPressable layerColor={colors.primary} radius={radius.group} accessibilityRole="button" accessibilityLabel={t("Aggiungi persona")} disabled={disabled} onPress={onPress}
      style={[styles.add, { borderColor: colors.outline }]}>
      <SvgIcon shape={iconShapes.plus} size={32} color={colors.primary} />
      <Text variant="titleMedium" style={{ color: colors.primary }}>{t("Aggiungi")}</Text>
    </StateLayerPressable>
  </View>;
}

const tileHeight = 144;
const styles = StyleSheet.create({
  cell: { minWidth: 0 },
  tile: { minWidth: 0, minHeight: tileHeight, alignItems: 'center', justifyContent: 'center', borderRadius: radius.group, paddingTop: spacing.lg, paddingBottom: spacing.sm },
  circle: { width: 60, height: 60, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  smallCircle: { width: 40, height: 40, flexShrink: 0 },
  initial: { fontSize: 25, lineHeight: 32, fontWeight: '700' },
  smallInitial: { fontSize: 17, lineHeight: 24 },
  // The same height for the owner's name and the fields, as wide as the tile: all of it below the circle takes the press.
  name: { width: '100%', minHeight: layout.minTouch, justifyContent: 'center', paddingHorizontal: spacing.md },
  owner: { textAlign: 'center' },
  input: { textAlign: 'center', paddingVertical: 0, borderWidth: 0, backgroundColor: 'transparent', outlineStyle: 'none', textOverflow: 'ellipsis' } as object,
  error: { textAlign: 'center', paddingHorizontal: spacing.sm, paddingBottom: spacing.xs },
  remove: { position: 'absolute', top: 0, right: 0, width: layout.minTouch, height: layout.minTouch, alignItems: 'center', justifyContent: 'center' },
  add: { flexGrow: 1, minHeight: tileHeight, alignItems: 'center', justifyContent: 'center', gap: spacing.sm, ...dashedOutline },
});
