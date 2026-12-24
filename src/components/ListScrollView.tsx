import type { ComponentProps } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

type Props = Pick<ComponentProps<typeof ScrollView>, 'children' | 'contentContainerStyle'>;

export function ListScrollView({ children, contentContainerStyle }: Props) {
  return <View style={styles.area}>
    <ScrollView {...{ dataSet: { screenScroll: 'true' } }} contentContainerStyle={contentContainerStyle}>
      {children}
    </ScrollView>
  </View>;
}

const styles = StyleSheet.create({
  area: { flex: 1, minHeight: 0 },
});
