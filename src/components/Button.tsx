import { useLayoutEffect, useRef, type ComponentProps } from 'react';
import { SvgIcon, iconShapes } from './SvgIcon';
import { screenActionStyles, useScreenActions } from './screenActions';
import { StyleSheet } from 'react-native';
import { Button as PaperButton, useTheme } from 'react-native-paper';
import { layout, radius, spacing } from '../theme/tokens';
import { glassOf } from '../theme/theme';
import { useSizeClass } from '../theme/useSizeClass';

// The one button of the app: Paper's button with a 48 dp touch height. Corner radius comes from the
// token `radius.button` (16 dp, as fields and cards). Callers still choose the role: contained (primary),
// contained-tonal / outlined (secondary), text (tertiary), DangerButton (destructive).
// Outlined buttons are filled with the background of the surface they sit on (28 November, on request): the background
// animation never shows through them, as through fields and cards.
// Paper puts every extra prop on the box around the button, where `aria-expanded` means nothing: it is set on the button itself.
export function Button({ contentStyle, style, buttonColor, 'aria-expanded': expanded, ...rest }: ComponentProps<typeof PaperButton>) {
  // Paper's type leaves out the null of an empty ref.
  const touchable = useRef(null) as unknown as NonNullable<ComponentProps<typeof PaperButton>['touchableRef']>;
  useLayoutEffect(() => {
    const node = touchable.current as unknown;
    if (!(node instanceof HTMLElement)) return;
    if (expanded === undefined) node.removeAttribute('aria-expanded'); else node.setAttribute('aria-expanded', String(expanded));
  }, [expanded]);
  const { colors } = useTheme();
  const fill = buttonColor ?? (rest.mode === 'outlined' ? colors.background : undefined);
  return <PaperButton touchableRef={touchable} {...rest} buttonColor={fill} style={[{ borderRadius: radius.button }, style]} contentStyle={[{ minHeight: layout.minTouch }, contentStyle]} />;
}

// Balanced padding for `compact` buttons with a leading icon (phones). Paper puts the icon 8 dp from the edge with 8 dp on
// the trailing side, but the 18 dp icons carry their own whitespace, so the content looked pushed towards the end. Pass
// `content` as contentStyle and `label` as labelStyle. Measured ink (close, pencil, play, plus): 12 / 8 / 12 dp (snug, same
// width as Paper).
export const compactIconPadding = {
  snug: StyleSheet.create({ content: { paddingLeft: 0 }, label: { marginLeft: spacing.xs, marginRight: spacing.md } }),
} as const;

// Actions of dialogs, confirmations and inline choices, the same everywhere (user's request, 21 November, after the receipt
// scan dialog): the way back ("Annulla", "Indietro") is outlined, the confirmation contained (destructive ones pass
// `danger`), each at least 112 wide and 48 tall, 12 apart. Paper's Dialog.Actions clones its direct children adding `compact`
// and 8 dp after every button but the last: these buttons drop that margin (their style is applied last), so the space between
// them is only the `gap` of `dialogActionsRow`, also where they sit in a plain View. The `compact` it adds is overridden too:
// it shrinks the label's side margins from 24 to 8, so a label longer than the minimum width ("Usa questi dati") looked
// cramped next to the others.
// `small`: the date picker only (user's request, 21 November: "Annulla" and "OK" looked too big under the calendar), 40 tall
// (the Material 3 button height); shorter on 22 November (user's request): 16 beside the label instead of 24 and at least 72
// wide; later the same day both 88 wide (user's request: "Annulla" and "OK" the same length), which "Annulla" fits; then 44 tall
// (user's request, 22 November: "slightly" taller), still below the 48 of the other dialog buttons.
const dialogActionStyles = StyleSheet.create({ button: { minWidth: 112, marginRight: 0, borderRadius: radius.pill }, phone: { minWidth: 96 }, small: { minWidth: 88 }, smallContent: { minHeight: 44 },
  smallLabel: { marginHorizontal: spacing.lg } });
const dialogAction = dialogActionStyles.button;
export const dialogActionsRow = StyleSheet.create({ row: { flexWrap: 'wrap', gap: spacing.md } }).row;
// "Annulla" and the confirmation kept together next to a left-hand action (Elimina): when the row wraps on a narrow phone, the
// pair moves under it as one unit, never split.
export const dialogActionPair = StyleSheet.create({ pair: { flexDirection: 'row', gap: spacing.md, marginLeft: 'auto' } }).pair;

// `narrowOnPhone`: 96 instead of 112 on phones, for "Annulla"/"Salva" next to the trash of the edit dialogs (expense,
// template, product), so that the three fit one row from 360 px (user's request, 21 November).
type ActionProps = Omit<ComponentProps<typeof PaperButton>, 'mode'> & { narrowOnPhone?: boolean; small?: boolean };
function useActionStyle(narrowOnPhone?: boolean, small?: boolean) {
  const phone = useSizeClass() === 'compact';
  if (small) return [dialogAction, dialogActionStyles.small];
  return narrowOnPhone && phone ? [dialogAction, dialogActionStyles.phone] : dialogAction;
}
export function CancelButton({ style, narrowOnPhone, small, contentStyle, labelStyle, ...rest }: ActionProps) {
  // In a screen's actions (those that cannot be dismissed, e.g. a scan in progress) a pill like "Salva" (user's request, 27 November).
  const onScreen = useScreenActions();
  return <Button {...rest} compact={false} mode="outlined" style={[style, useActionStyle(narrowOnPhone, small), onScreen && screenActionStyles.pill]}
    contentStyle={[small && dialogActionStyles.smallContent, contentStyle]}
    labelStyle={[small && dialogActionStyles.smallLabel, labelStyle]} />;
}
// `danger`: a confirmation that deletes or discards, in the look of DangerButton.
export function ConfirmButton({ style, narrowOnPhone, small, contentStyle, labelStyle, danger, ...rest }: ActionProps & { danger?: boolean }) {
  const dangerLook = useDanger();
  // In a screen's actions: a full-width pill like "Salva" of Nuova spesa (screenActions.ts).
  const onScreen = useScreenActions();
  return <Button {...rest} {...(danger ? dangerLook.colors : null)} compact={false} mode="contained" style={[style, useActionStyle(narrowOnPhone, small), onScreen && screenActionStyles.button, danger && dangerLook.style]}
    contentStyle={[small && dialogActionStyles.smallContent, contentStyle, onScreen && screenActionStyles.content, danger && dangerStyles.content]}
    labelStyle={[small && dialogActionStyles.smallLabel, labelStyle, onScreen && screenActionStyles.label]} />;
}

export function ResetButton({ style, disabled, children, onPress }: Pick<ComponentProps<typeof PaperButton>, 'style' | 'disabled' | 'children' | 'onPress'>) {
  const { colors } = useTheme();
  return <Button mode="contained-tonal" buttonColor={disabled ? undefined : colors.primaryContainer}
    textColor={disabled ? undefined : colors.onPrimaryContainer} labelStyle={{ fontWeight: '700' }}
    style={[{ borderRadius: radius.pill }, style]} onPress={onPress} disabled={disabled}
    icon={({ size, color }) => <SvgIcon shape={iconShapes.rotateCcw} size={size} color={color} />}>{children}</Button>;
}

// Every "Elimina" with a label: the card surface with its hairline outline and the label in the error colour, as in DeleteBox (27 December,
// on request: the red fill was too bright), pill-shaped. Layout (width, alignment) stays with the caller.
export function DangerButton({ style, contentStyle, ...rest }: Omit<ComponentProps<typeof PaperButton>, 'mode' | 'buttonColor' | 'textColor'>) {
  const danger = useDanger();
  return <Button {...rest} mode="contained" {...danger.colors} style={[style, danger.style]} contentStyle={[contentStyle, dangerStyles.content]} />;
}
function useDanger() {
  const { colors } = useTheme();
  const glass = glassOf(colors);
  return { colors: { buttonColor: glass.glassSolid, textColor: colors.error }, style: [dangerStyles.pill, { borderColor: glass.glassBorder }] };
}
// The margin takes back the height of the outline: as tall as the filled button beside it.
const dangerStyles = StyleSheet.create({ pill: { borderRadius: radius.pill, borderWidth: 1 }, content: { marginVertical: -1 } });
