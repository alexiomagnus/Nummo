import { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { SvgIcon, iconShapes } from './SvgIcon';
import { bezier } from '../theme/motion';
import { layout, motion, radius, spacing } from '../theme/tokens';

// Claude's own colour, the same in every theme.
const claudeColor = '#D97757';
const keyframes = '@keyframes nummo-claude-turn { to { transform: rotate(360deg); } }';
// It opens slowly and closes at once: the text fades before the width has gone, so a second press answers immediately (27 December, on report).
const move = (property: string, open: boolean, exit: number = motion.short) => `${property} ${open ? motion.long * 1.5 : exit}ms ${bezier(open ? motion.enter : motion.easing)}`;

// Pressed: open on every page that shows it, until it is pressed again or the app is loaded again.
let kept = false;

// "Built by one human": the mouse over it opens (a click, a tap or Enter keeps open) "...and Claude too" beside it, whose symbol grows in and keeps turning
// while it is open (27 December, on request). English in both languages. GlobalStyle stops the motion when it is reduced.
// Only in Info and at the foot of the screens before the access (PublicFooter).
export function CreatorCredit() {
  const { colors } = useTheme();
  const [hovered, setHovered] = useState(false);
  const [pinned, setPinned] = useState(kept);
  const open = hovered || pinned;
  // The second press closes it even with the mouse still over it; the next time the mouse comes it opens again.
  const press = () => { kept = !pinned; setPinned(kept); if (!kept) setHovered(false); };
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Built by one human ...and Claude too" {...{ dataSet: { focusRing: 'control' } }}
      onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)} onPress={press} style={styles.credit}>
      <style>{keyframes}</style>
      <Text variant="labelLarge" style={{ color: colors.onSurfaceVariant }}>Built by one human</Text>
      {/* A grid column from 0fr to 1fr: the width of the text without measuring it. */}
      <div aria-hidden style={{ display: 'grid', gridTemplateColumns: open ? '1fr' : '0fr', opacity: open ? 1 : 0, transition: `${move('grid-template-columns', open)}, ${move('opacity', open, motion.fade)}` }}>
        <div style={{ overflow: 'hidden', minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: spacing.xs, width: 'max-content', paddingLeft: spacing.xs, transform: open ? 'none' : `translateX(-${spacing.md}px)`, transition: move('transform', open) }}>
            <Text variant="labelLarge" style={styles.claude}>...and</Text>
            <div style={{ display: 'flex', transform: open ? 'none' : 'scale(0.2) rotate(-180deg)', transition: move('transform', open) }}>
              {/* Paused, not removed, when closed: the symbol leaves from the angle it has reached. */}
              <div style={{ display: 'flex', animation: 'nummo-claude-turn 6s linear infinite', animationPlayState: open ? 'running' : 'paused' }}>
                <SvgIcon shape={iconShapes.claude} size={16} color={claudeColor} />
              </div>
            </div>
            <Text variant="labelLarge" style={styles.claude}>Claude too</Text>
          </div>
        </div>
      </div>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  claude: { color: claudeColor },
  credit: { flexDirection: 'row', alignSelf: 'center', justifyContent: 'center', alignItems: 'center', minHeight: layout.minTouch, paddingHorizontal: spacing.sm, borderRadius: radius.pill },
});
