import { Text, useTheme } from 'react-native-paper';

export function CreatorCredit() {
  const { colors } = useTheme();
  return <Text variant="labelMedium" style={{ color: colors.onSurfaceVariant, textAlign: 'center' }}>made by love</Text>;
}
