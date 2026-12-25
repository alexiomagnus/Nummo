import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { SvgIcon, iconShapes } from './SvgIcon';
import { spacing } from '../theme/tokens';

export function CreatorCredit() {
  const { colors } = useTheme();
  return (
    <View style={styles.credit}>
      <Text variant="labelMedium" style={{ color: colors.onSurfaceVariant }}>Built with Claude</Text>
      <View style={styles.heart}><SvgIcon shape={iconShapes.heart} size={14} color={colors.primary} /></View>
    </View>
  );
}

const styles = StyleSheet.create({
  heart: { transform: [{ translateY: -1 }] },
  credit: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: spacing.xs },
});
