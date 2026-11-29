import { useRef, type ComponentProps } from 'react';
import { ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { spacing } from '../theme/tokens';
import { ListJump, ListJumpClearance } from './ListJump';

type Props = Pick<ComponentProps<typeof ScrollView>, 'children' | 'contentContainerStyle'>;

export function ListScrollView({ children, contentContainerStyle }: Props) {
  const scroller = useRef<ScrollViewInstance>(null);
  return <View style={styles.area}>
    <ScrollView ref={scroller} contentContainerStyle={contentContainerStyle}>
      {children}
      <ListJumpClearance />
    </ScrollView>
    <ListJump scroller={scroller} bottom={spacing.sm} />
  </View>;
}

const styles = StyleSheet.create({
  area: { flex: 1, minHeight: 0 },
});
