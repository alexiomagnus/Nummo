import { useRef, type ComponentProps } from 'react';
import { ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { FastScrollbar } from './FastScrollbar';

type Props = Pick<ComponentProps<typeof ScrollView>, 'children' | 'contentContainerStyle'>;

export function ListScrollView({ children, contentContainerStyle }: Props) {
  const scroller = useRef<ScrollViewInstance>(null);
  return <View style={styles.area}>
    <ScrollView ref={scroller} {...{ dataSet: { screenScroll: 'true' } }} contentContainerStyle={contentContainerStyle}>
      {children}
    </ScrollView>
    <FastScrollbar scroller={scroller} />
  </View>;
}

const styles = StyleSheet.create({
  area: { flex: 1, minHeight: 0 },
});
