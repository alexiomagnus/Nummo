import { Text, useTheme } from 'react-native-paper';
import { SvgIcon, iconShapes } from './SvgIcon';

export function CreatorCredit() {
  const { colors } = useTheme();
  return (
    <Text variant="labelMedium" style={{ color: colors.onSurfaceVariant, textAlign: 'center' }}>
      Made by love <SvgIcon shape={iconShapes.heart} size={14} color={colors.primary} />
    </Text>
  );
}
