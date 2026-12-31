import { useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { DoneButton } from '../../components/DoneButton';
import { PageHeader } from '../../components/PageHeader';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { useI18n } from '../../i18n/I18nProvider';
import { glassSurface } from '../../theme/theme';
import { radius, spacing } from '../../theme/tokens';
import { useSizeClass } from '../../theme/useSizeClass';
import { EggArt } from './EggArt';
import { eggChip, eggWords } from './openEggs';
import { gameStyles, useGameRoom } from './gameParts';

export type Egg = 'minesweeper' | 'snake' | 'spectrum';

const gap = spacing.md;
// Compact: where the words end and the drawing begins, so that they never overlap.
const wordsEnd = 232;

// What the held Nummo card opens (27 December, on request; until then Campo minato at once): a choice of three, as illustrated
// strips that share the height of the page (chosen among six drawings).
export function EasterEggs({ onOpen, onBack }: { onOpen: (egg: Egg) => void; onBack: () => void }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const wide = useSizeClass() !== 'compact';
  const frame = useRef<HTMLDivElement>(null);
  const room = useGameRoom(frame, null);
  const height = Math.max(112, Math.min(190, Math.floor(((room ?? 0) - gap * 2) / 3)));
  const eggs = [
    { egg: 'minesweeper', icon: iconShapes.mine, title: t("Campo minato"), text: t("Scopri le caselle ed evita le mine") },
    { egg: 'snake', icon: iconShapes.snake, title: t("Snake"), text: t("Raccogli le monete, evita i bordi") },
    { egg: 'spectrum', icon: iconShapes.spectrum, title: t("Visualizzatore di frequenze"), text: t("I suoni intorno a te, dal microfono") },
  ] as const;
  return (
    <View role="article" aria-label={t("Easter egg")} style={gameStyles.root} {...{ dataSet: { gamePage: 'true' } }}>
      <PageHeader title={t("Easter egg")} action={<DoneButton onPress={onBack} />} />
      <div ref={frame} style={{ display: 'flex', flexDirection: 'column', gap }}>
        {eggs.map(({ egg, icon, title, text }) => (
          <StateLayerPressable key={egg} layerColor={colors.onSurface} radius={radius.large} role="button" accessibilityLabel={`${title}. ${text}`}
            onPress={() => onOpen(egg)} style={[styles.strip, glassSurface(colors), { height }, wide && styles.stripWide]}>
            <div aria-hidden style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: wide ? '45%' : wordsEnd, pointerEvents: 'none',
              maskImage: `linear-gradient(90deg, transparent, black ${wide ? 45 : 35}%)` }}><EggArt egg={egg} wide={wide} /></div>
            <View {...eggChip(egg)} style={[styles.icon, wide && styles.iconWide, { backgroundColor: colors.primaryContainer }]}><SvgIcon shape={icon} size={wide ? 32 : 24} color={colors.onPrimaryContainer} /></View>
            <View {...eggWords} style={wide ? styles.wordsWide : styles.words}>
              <Text variant={wide ? 'titleLarge' : 'titleMedium'} style={styles.title}>{title}</Text>
              <Text variant={wide ? 'bodyLarge' : 'bodyMedium'} style={{ color: colors.onSurfaceVariant }}>{text}</Text>
            </View>
          </StateLayerPressable>
        ))}
      </div>
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg },
  stripWide: { gap: spacing.lg, paddingHorizontal: spacing.xl },
  icon: { width: 44, height: 44, borderRadius: radius.card, alignItems: 'center', justifyContent: 'center' },
  iconWide: { width: 60, height: 60, borderRadius: radius.control },
  words: { width: wordsEnd - spacing.lg - 44 - spacing.md - spacing.xs, gap: 2 },
  wordsWide: { flexBasis: '45%', flexShrink: 1, gap: 2 },
  title: { fontWeight: '600' },
});
