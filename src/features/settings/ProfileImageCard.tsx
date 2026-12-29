import { useRef, useState, type ReactNode } from 'react';
import { Image, StyleSheet, View, type ViewStyle } from 'react-native';
import { HelperText, useTheme } from 'react-native-paper';
import { TextField } from '../../components/TextField';
import { Button } from '../../components/Button';
import { ListGroup, RowBody } from '../../components/ActionList';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { useI18n } from '../../i18n/I18nProvider';
import { fillTransition } from '../../theme/motion';
import { motion, radius, spacing } from '../../theme/tokens';
import { clipToLength } from '../../domain/policy';
import { maxUserNameLength } from './preferences';
import { prepareAvatar } from '../receipts/image';
import { profileAvatarLabels, profileAvatars, profileAvatarSvg } from './profileAvatars';
import { accentSwatchColor } from '../../theme/theme';
import { maxPhotoLength, noProfileImage, type ProfileImage } from './profileImage';
import { saveProfileImage, useProfileImage } from './useProfileImage';

// Size of the account button's picture, and of every choice in the card, so that a choice looks exactly like the button
// (user's report, 22 November); the preview is twice as large.
export const accountAvatarSize = 36;

// A discreet change of picture: the new one fades in from 92 %. Only after a change, never at the first paint (the
// header would blink at every start); `prefers-reduced-motion` reduces it to ~0 (GlobalStyle).
const changeAnimation = {
  animationKeyframes: { from: { opacity: 0, transform: 'scale(0.92)' }, to: { opacity: 1, transform: 'scale(1)' } },
  animationDuration: `${motion.medium}ms`,
  animationTimingFunction: `cubic-bezier(${motion.enter.join(', ')})`,
  animationFillMode: 'both',
} as ViewStyle;
const imageKey = (image: ProfileImage) =>
  image.kind === 'avatar' ? `avatar:${image.avatar}` : image.kind === 'photo' ? `photo:${image.photo.length}:${image.photo.slice(-24)}` : 'none';

// The round picture of the account button: the person glyph, one of the five avatars (light or dark drawing) or the
// photo. `googlePhoto` (Advanced mode): shown instead of the person glyph when nothing is chosen; if it does not load,
// the person glyph again, or `fallback`. Decorative: the button and the choices carry their own labels.
export function ProfileAvatar({ image, size, googlePhoto = null, fallback }: { image: ProfileImage; size: number; googlePhoto?: string | null; fallback?: ReactNode }) {
  const { colors, dark } = useTheme();
  const [failed, setFailed] = useState<string | null>(null);
  const google = image.kind === 'none' && googlePhoto && failed !== googlePhoto ? googlePhoto : null;
  const key = google ? `google:${google}` : imageKey(image);
  const first = useRef(key);
  return (
    <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2, backgroundColor: colors.primaryContainer }]} aria-hidden>
      <View key={key} style={[styles.fill, key !== first.current && changeAnimation]}>
        {image.kind === 'avatar' ? <Image accessible={false} style={styles.picture}
          source={{ uri: `data:image/svg+xml,${encodeURIComponent(profileAvatarSvg(image.avatar, dark))}` }} />
          : image.kind === 'photo' ? <img src={image.photo} alt="" draggable={false} width={size} height={size}
            style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
            : google ? <img src={google} alt="" draggable={false} width={size} height={size} referrerPolicy="no-referrer"
              onError={() => setFailed(google)} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
            : fallback ?? <SvgIcon shape={iconShapes.user} size={Math.round(size * 0.61)} color={colors.onPrimaryContainer} />}
      </View>
    </View>
  );
}

// Where the picture is kept (`local` or the UID) and, in the Advanced mode, the account's Google photo.
export type ProfileScope = Readonly<{ scope: string; googlePhoto: string | null }>;

// Scope of the Standard mode's picture; any other scope is an Advanced mode account. The ring in the main colour around the
// account picture marks the Advanced mode by itself, never the Standard one (user's choice, 22 November: before, a switch).
export const localProfileScope = 'local';

// The picture of the Standard mode's account button.
export function StandardAvatar({ size = accountAvatarSize }: { size?: number }) {
  return <ProfileAvatar image={useProfileImage(localProfileScope)} size={size} />;
}

// Settings card with the name and the picture of the account menu, both modes (the Advanced one since 22 November, on request): there "nothing chosen" is the Google photo.
// Every choice applies at once. The preview has the ring of the account button in the Advanced mode (any scope but `local`).
export function ProfileImageCard({ scope, googlePhoto, name, onName }: ProfileScope & { name: string; onName: (name: string) => void }) {
  const ring = scope !== localProfileScope;
  const { t } = useI18n();
  const { colors } = useTheme();
  const image = useProfileImage(scope);
  const ringColor = accentSwatchColor(colors);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const choose = (next: ProfileImage) => {
    setError(saveProfileImage(next, scope) ? null : 'Il browser non ha salvato l’immagine: lo spazio per i dati del sito è pieno o bloccato.');
  };
  const upload = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try { choose({ kind: 'photo', photo: await prepareAvatar(file, 192, maxPhotoLength) }); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Formato non supportato: usa una foto JPEG, PNG o WebP.'); }
    finally { setBusy(false); }
  };
  const option = (key: string, label: string, selected: boolean, shown: ProfileImage, onPress: () => void, photo: string | null = null) => (
    <StateLayerPressable key={key} layerColor={colors.onSurface} radius={radius.pill} accessibilityRole="radio" aria-checked={selected}
      accessibilityLabel={`${label}${selected ? t(", selezionata") : ''}`} {...({ title: label } as object)} onPress={onPress}
      style={[styles.option, styles.avatarOption, fillTransition, { borderColor: selected ? colors.onSurface : 'transparent' }]}>
      <ProfileAvatar image={shown} size={accountAvatarSize} googlePhoto={photo} />
    </StateLayerPressable>
  );
  return (
    <ListGroup icon={iconShapes.face} label={t("Profilo")}>
      <RowBody>
        <TextField label={t("Il tuo nome")} accessibilityLabel={t("Il tuo nome")} value={name}
          onChangeText={(text) => onName(clipToLength(text, maxUserNameLength))} autoComplete="off" autoCapitalize="words" autoCorrect={false} icon={iconShapes.user} />
      </RowBody>
      <RowBody>
      <View style={styles.current}>
        <View style={[styles.ring, fillTransition, { borderColor: ring ? ringColor : 'transparent' }]}>
          <ProfileAvatar image={image} size={accountAvatarSize * 2} googlePhoto={googlePhoto} />
        </View>
      </View>
      <View style={styles.options} role="radiogroup" aria-label={t("Immagine del profilo")}>
        {option('none', googlePhoto ? t("Foto di Google") : t("Nessuna immagine"), image.kind === 'none', noProfileImage, () => choose(noProfileImage), googlePhoto)}
        {image.kind === 'photo' && option('photo', t("La tua foto"), true, image, () => {})}
        {profileAvatars.map((avatar) => option(avatar, t("Avatar {p0}", { p0: t(profileAvatarLabels[avatar]) }),
          image.kind === 'avatar' && image.avatar === avatar, { kind: 'avatar', avatar }, () => choose({ kind: 'avatar', avatar })))}
      </View>
      <View style={styles.actions}>
        <Button mode="outlined" loading={busy} disabled={busy} style={styles.upload} onPress={() => input.current?.click()}
          icon={({ size, color }) => <SvgIcon shape={iconShapes.image} size={size} color={color} />}>
          {image.kind === 'photo' ? t("Cambia foto") : t("Carica una foto")}
        </Button>
      </View>
      {error && <HelperText type="error" accessibilityRole="alert" style={styles.helper}>{t(error)}</HelperText>}
      <input ref={input} type="file" accept="image/*" hidden
        onChange={(event) => { void upload(event.target.files?.[0]); event.target.value = ''; }} />
      </RowBody>
    </ListGroup>
  );
}

const styles = StyleSheet.create({
  avatar: { overflow: 'hidden' },
  fill: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  picture: { width: '100%', height: '100%' },
  current: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  // The ring of the account button, doubled with the preview (3 + 3 around 72), centred like it; transparent when off, so nothing moves.
  ring: { width: accountAvatarSize * 2 + 12, height: accountAvatarSize * 2 + 12, borderRadius: radius.pill, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  option: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderRadius: radius.pill },
  // The selection of an avatar looks like that of "Colore dell'anello" (user's request, 22 November): the same onSurface ring
  // (white on dark, dark on light) with the same 6 between ring and picture: 36 + 2 × 6 + 2 × 2 = 52.
  avatarOption: { width: accountAvatarSize + 2 * 6 + 2 * 2, height: accountAvatarSize + 2 * 6 + 2 * 2 },
  // Room between the avatars and "Carica una foto" (27 November, on request).
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.md },
  // A pill (27 December, on request).
  upload: { borderRadius: radius.pill },
  helper: { paddingHorizontal: 0 },
});
