import { useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { Portal } from '../../components/Portal';
import { AppDialog as Dialog } from '../../components/AppDialog';
import { ConfirmButton } from '../../components/Button';
import { useI18n } from '../../i18n/I18nProvider';
import { glassOf } from '../../theme/theme';
import { radius, spacing } from '../../theme/tokens';
import type { Egg } from './EasterEggs';
import { numberColors } from './gameParts';

const seenKey = (egg: Egg) => `nummo.easterEgg.intro.${egg}.v1`;
// Storage unavailable: it simply reads as the first time.
const wasSeen = (egg: Egg) => { try { return localStorage.getItem(seenKey(egg)) !== null; } catch { return false; } };
const remember = (egg: Egg) => { try { localStorage.setItem(seenKey(egg), '1'); } catch { /* see above */ } };

// How to use an easter egg, in two small moving drawings, only the first time it is opened in this browser (27 December, on request).
// `touch`: gestures of the finger, otherwise the keyboard and the mouse.
export function EggIntro({ egg, touch }: { egg: Egg; touch: boolean }) {
  const { t } = useI18n();
  const [visible, setVisible] = useState(() => !wasSeen(egg));
  const close = () => { remember(egg); setVisible(false); };
  const title = egg === 'spectrum' ? t("Come funziona") : t("Come si gioca");
  const panels: readonly (readonly [ReactNode, string])[] = egg === 'snake' ? [
    [<SnakeTurn touch={touch} />, touch ? t("Scorri con il dito per girare") : t("Usa le frecce per girare")],
    [<SnakePause touch={touch} />, touch ? t("Tocca per fermarti, tocca ancora per ripartire") : t("Premi spazio per fermarti e per ripartire")],
  ] : egg === 'minesweeper' ? [
    [<Mine touch={touch} />, touch ? t("Tocca per scoprire: il numero conta le mine vicine") : t("Clic per scoprire: il numero conta le mine vicine")],
    [<Mine touch={touch} flag />, touch ? t("Tieni premuto dove pensi ci sia una mina") : t("Clic destro dove pensi ci sia una mina")],
  ] : [
    [<Listen touch={touch} />, t("Premi Avvia e fai un suono")],
    [<Pitch />, t("Suoni bassi a sinistra, acuti a destra")],
  ];
  return <Portal><Dialog variant="alert" label={title} visible={visible} onDismiss={close} style={{ maxWidth: 440 }}>
    <ScrollView style={styles.scroll} contentContainerStyle={styles.body}>
      <style>{keyframes}</style>
      <Text variant="titleLarge" accessibilityRole="header" style={styles.center}>{title}</Text>
      <View style={styles.panels}>
        {panels.map(([drawing, text]) => <View key={text} style={styles.panel}>
          {drawing}
          <Text variant="bodyMedium" style={styles.center}>{text}</Text>
        </View>)}
      </View>
      <ConfirmButton onPress={close} style={styles.done}>{t("Ho capito")}</ConfirmButton>
    </ScrollView>
  </Dialog></Portal>;
}

// Each drawing is one loop of `loop` ms. Without its animation (reduced motion) an element keeps its own attributes, chosen to
// make a still that explains itself.
const loop = 3600;
const play = (name: string, more: object = {}) => ({ animation: `nummo-egg-${name} ${loop}ms linear infinite`, ...more });
const around = { transformBox: 'fill-box', transformOrigin: 'center' } as const;
const keyframes = `
@keyframes nummo-egg-scene { 0% { opacity: 0; } 6%, 92% { opacity: 1; } 100% { opacity: 0; } }
@keyframes nummo-egg-turn-body { 0%, 4% { stroke-dashoffset: 0; } 88%, 100% { stroke-dashoffset: -112px; } }
@keyframes nummo-egg-turn-head { 0%, 4% { transform: translate(12px, 92px); } 47.5% { transform: translate(70px, 92px) rotate(0deg); } 51% { transform: translate(70px, 87.3px) rotate(-90deg); } 88%, 100% { transform: translate(70px, 38px) rotate(-90deg); } }
@keyframes nummo-egg-swipe { 0%, 18% { transform: translate(104px, 90px); opacity: 0; } 27%, 32% { transform: translate(104px, 90px); opacity: 1; } 47%, 54% { transform: translate(104px, 46px); opacity: 1; } 62%, 100% { transform: translate(104px, 46px); opacity: 0; } }
@keyframes nummo-egg-key { 0%, 40% { transform: none; opacity: 0.35; } 45%, 54% { transform: translateY(2px); opacity: 1; } 60%, 100% { transform: none; opacity: 0.35; } }
@keyframes nummo-egg-walk { 0% { transform: translateX(-46px); } 34%, 66% { transform: translateX(0); } 100% { transform: translateX(46px); } }
@keyframes nummo-egg-paused { 0%, 34% { opacity: 0; } 37%, 64% { opacity: 1; } 67%, 100% { opacity: 0; } }
@keyframes nummo-egg-twice { 0%, 26% { transform: translateY(7px); } 32%, 36% { transform: none; } 42%, 58% { transform: translateY(7px); } 64%, 68% { transform: none; } 74%, 100% { transform: translateY(7px); } }
@keyframes nummo-egg-twice-lit { 0%, 30% { opacity: 0.35; } 33%, 37% { opacity: 1; } 42%, 62% { opacity: 0.35; } 65%, 69% { opacity: 1; } 74%, 100% { opacity: 0.35; } }
@keyframes nummo-egg-tap { 0%, 22% { transform: translateY(9px); } 30%, 36% { transform: none; } 46%, 100% { transform: translateY(9px); } }
@keyframes nummo-egg-hold { 0%, 14% { transform: translateY(9px); } 22%, 56% { transform: none; } 66%, 100% { transform: translateY(9px); } }
@keyframes nummo-egg-ring { 0%, 22% { stroke-dashoffset: 100; opacity: 1; } 50% { stroke-dashoffset: 0; opacity: 1; } 56%, 100% { stroke-dashoffset: 0; opacity: 0; } }
@keyframes nummo-egg-lit { 0%, 26% { opacity: 0; } 30%, 38% { opacity: 1; } 44%, 100% { opacity: 0; } }
@keyframes nummo-egg-lit-flag { 0%, 42% { opacity: 0; } 46%, 54% { opacity: 1; } 60%, 100% { opacity: 0; } }
@keyframes nummo-egg-cover { 0%, 33% { opacity: 1; } 38%, 100% { opacity: 0; } }
@keyframes nummo-egg-after-tap { 0%, 33% { opacity: 0; transform: scale(0.4); } 40%, 100% { opacity: 1; transform: none; } }
@keyframes nummo-egg-after-hold { 0%, 49% { opacity: 0; transform: scale(0.4); } 56%, 100% { opacity: 1; transform: none; } }
@keyframes nummo-egg-sound { 0%, 36% { transform: scaleY(0.08); } 46% { transform: scaleY(1); } 55% { transform: scaleY(0.45); } 66% { transform: scaleY(0.9); } 78% { transform: scaleY(0.5); } 90% { transform: scaleY(0.8); } 100% { transform: scaleY(0.08); } }
@keyframes nummo-egg-low { 0%, 6% { transform: scaleY(0.12); } 18%, 32% { transform: scaleY(1); } 46%, 100% { transform: scaleY(0.12); } }
@keyframes nummo-egg-high { 0%, 50% { transform: scaleY(0.12); } 62%, 78% { transform: scaleY(1); } 92%, 100% { transform: scaleY(0.12); } }`;

function Scene({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return <svg aria-hidden viewBox="0 0 140 120" style={{ display: 'block', width: '100%', borderRadius: radius.card, background: glassOf(colors).glass, boxShadow: `inset 0 0 0 1px ${colors.outline}` }}>{children}</svg>;
}

// The tip of the finger is at (0, 0).
function Hand() {
  const { colors } = useTheme();
  return <path transform="scale(1.5) translate(-8 -3)" d="M6 14V4a2 2 0 0 1 4 0v4.6a2 2 0 0 1 4 .4 2 2 0 0 1 4 1 2 2 0 0 1 4 1v3a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.9-6-2.3l-3.6-3.6a2 2 0 0 1 2.8-2.9Z"
    fill={colors.onSurface} stroke={colors.surface} strokeWidth={1.2} strokeLinejoin="round" />;
}

// `lit`: the animation of the button in use.
function Mouse({ right = false, lit }: { right?: boolean; lit: string }) {
  const { colors } = useTheme();
  return <g>
    <rect x={-13} y={0} width={26} height={38} rx={13} fill={colors.surface} stroke={colors.onSurface} strokeWidth={2} />
    <path d={right ? 'M0 1a12 12 0 0 1 12 12v3H0Z' : 'M0 1a12 12 0 0 0-12 12v3H0Z'} fill={colors.tertiary} style={play(lit)} />
    <path d="M-13 16H13M0 0V16" stroke={colors.onSurface} strokeWidth={2} />
  </g>;
}

function Eyes() {
  const { colors } = useTheme();
  return <g fill={colors.onPrimary}><circle cx={1.5} cy={-2.6} r={1.4} /><circle cx={1.5} cy={2.6} r={1.4} /></g>;
}

function SnakeTurn({ touch }: { touch: boolean }) {
  const { colors } = useTheme();
  const key = (x: number, y: number, turn: number, used = false) => <g transform={`translate(${x} ${y})`}>
    <g opacity={used ? 1 : 0.35} style={used ? play('key') : undefined}>
      <rect x={-8} y={-8} width={16} height={16} rx={4} fill={colors.secondaryContainer} stroke={colors.onSecondaryContainer} strokeWidth={1.2} />
      <path d="M-3 1.5 0-2l3 3.5" transform={`rotate(${turn})`} fill="none" stroke={colors.onSecondaryContainer} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
    </g>
  </g>;
  return <Scene>
    <g style={play('scene')}>
      <circle cx={70} cy={20} r={5} fill={colors.tertiaryContainer} stroke={colors.tertiary} strokeWidth={1.8} />
      <path d="M-26 92H70V20" fill="none" stroke={colors.primary} strokeWidth={12} strokeLinecap="round" strokeLinejoin="round" strokeDasharray="38 400" strokeDashoffset={-82} style={play('turn-body')} />
      <g transform="translate(70 68) rotate(-90)" style={play('turn-head')}><Eyes /></g>
    </g>
    {touch ? <>
      <path d="M104 84V38M98 44l6-7 6 7" fill="none" stroke={colors.onSurfaceVariant} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" strokeDasharray="3 4" opacity={0.6} />
      <g transform="translate(104 62)" style={play('swipe')}><Hand /></g>
    </> : <>{key(111, 58, 0, true)}{key(93, 76, -90)}{key(111, 76, 180)}{key(129, 76, 90)}</>}
  </Scene>;
}

function SnakePause({ touch }: { touch: boolean }) {
  const { colors } = useTheme();
  return <Scene>
    <g style={play('scene')}><g style={play('walk')}>
      <path d="M36 40H84" stroke={colors.primary} strokeWidth={12} strokeLinecap="round" /><g transform="translate(84 40)"><Eyes /></g>
    </g></g>
    <g style={play('paused')}>
      <circle cx={112} cy={24} r={12} fill={colors.tertiaryContainer} />
      <path d="M108.5 19v10M115.5 19v10" stroke={colors.onTertiaryContainer} strokeWidth={3} strokeLinecap="round" />
    </g>
    {touch ? <g transform="translate(70 72)">
      <circle r={9} fill="none" stroke={colors.tertiary} strokeWidth={2.5} style={play('twice-lit')} />
      <g style={play('twice')}><Hand /></g>
    </g> : <g transform="translate(70 86)"><g style={play('twice-lit')}>
      <rect x={-36} y={-10} width={72} height={20} rx={6} fill={colors.secondaryContainer} stroke={colors.onSecondaryContainer} strokeWidth={1.5} />
      <path d="M-14-1v4h28v-4" fill="none" stroke={colors.onSecondaryContainer} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
    </g></g>}
  </Scene>;
}

function Mine({ touch, flag = false }: { touch: boolean; flag?: boolean }) {
  const { colors, dark, fonts } = useTheme();
  const numbers = numberColors(dark);
  // The cells around: a number where the field is already open, null where it is covered.
  const cells = flag ? [1, 1, null, 2, null, null, 1, 1, null] : [null, null, null, 1, null, null, 0, 1, null];
  const cover = <rect width={26} height={26} rx={6} fill={colors.primaryContainer} />;
  const open = <rect x={0.5} y={0.5} width={25} height={25} rx={6} fill="none" stroke={glassOf(colors).glassBorder} />;
  const count = (value: number) => value > 0 && <text x={13} y={18.5} textAnchor="middle" fontSize={16} fontWeight={700} fill={numbers[value - 1]}>{value}</text>;
  return <Scene>
    <g style={{ fontFamily: fonts.titleMedium.fontFamily }}>
      {cells.map((value, index) => <g key={index} transform={`translate(${(touch ? 28 : 12) + index % 3 * 29} ${10 + Math.floor(index / 3) * 29})`}>
        {index !== 4 ? value === null ? cover : <>{open}{count(value)}</> : flag ? <>
          {cover}
          <g style={play('after-hold', around)}><path transform="translate(4 3.5) scale(.8)" d="M6 21V4M6 4.5c4-2.5 7.5 2 12 0v9c-4.5 2-8-2.5-12 0" fill="none" stroke={colors.onPrimaryContainer} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" /></g>
        </> : <>
          {open}<g style={play('after-tap', around)}>{count(2)}</g>
          <g opacity={0} style={play('cover')}>{cover}</g>
        </>}
      </g>)}
    </g>
    {touch ? <g transform="translate(78 60)">
      {flag && <circle r={17} pathLength={100} fill="none" stroke={colors.tertiary} strokeWidth={3.5} strokeLinecap="round" strokeDasharray="100 100" transform="rotate(-90)" style={play('ring')} />}
      <g style={play(flag ? 'hold' : 'tap')}><Hand /></g>
    </g> : <g transform="translate(120 44)"><Mouse right={flag} lit={flag ? 'lit-flag' : 'lit'} /></g>}
  </Scene>;
}

const heights = [16, 30, 44, 34, 48, 28, 38, 22, 12];
function Listen({ touch }: { touch: boolean }) {
  const { colors, fonts } = useTheme();
  const { t } = useI18n();
  return <Scene>
    {heights.map((height, index) => <rect key={index} x={26 + index * 10} y={62 - height} width={7} height={height} rx={3} fill={colors.primary}
      style={play('sound', { transformBox: 'fill-box', transformOrigin: 'bottom', animationDelay: `${index * 37 % 5 * 30}ms`, animationFillMode: 'backwards' })} />)}
    <rect x={38} y={72} width={64} height={24} rx={12} fill={colors.primary} />
    <text x={70} y={88.5} textAnchor="middle" fontSize={12} fontWeight={600} fill={colors.onPrimary} style={{ fontFamily: fonts.titleMedium.fontFamily }}>{t("Avvia")}</text>
    <g transform="translate(92 88)">{touch ? <g style={play('tap')}><Hand /></g>
      : <g style={play('tap')}><path d="M0 0v17l4.4-4 3 6.6 3.4-1.6-3-6.4H14Z" fill={colors.onSurface} stroke={colors.surface} strokeWidth={1.4} strokeLinejoin="round" /></g>}</g>
  </Scene>;
}

function Pitch() {
  const { colors, fonts } = useTheme();
  const { t } = useI18n();
  const side = (x: number, name: string, wave: string, label: string, color: string) => <g>
    {[22, 44, 58, 40, 18].map((height, index) => <rect key={index} x={x + index * 10} y={78 - height} width={7} height={height} rx={3} fill={color}
      style={play(name, { transformBox: 'fill-box', transformOrigin: 'bottom' })} />)}
    <text x={x + 23.5} y={110} textAnchor="middle" fontSize={11} fontWeight={600} fill={colors.onSurface}>{label}</text>
    <path d={wave} transform={`translate(${x + 1.5} 90)`} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
  </g>;
  return <Scene><g style={{ fontFamily: fonts.titleMedium.fontFamily }}>
    {side(16, 'low', 'M0 0q11-9 22 0t22 0', t("Bassi"), colors.primary)}
    {side(77, 'high', 'M0 0q2.75-9 5.5 0t5.5 0 5.5 0 5.5 0 5.5 0 5.5 0 5.5 0 5.5 0', t("Acuti"), colors.tertiary)}
  </g></Scene>;
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 0 },
  body: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xl, gap: spacing.lg },
  center: { textAlign: 'center' },
  panels: { flexDirection: 'row', gap: spacing.md },
  panel: { flex: 1, minWidth: 0, gap: spacing.sm },
  done: { alignSelf: 'center' },
});
