import { useState, type ComponentProps } from 'react';
import { StyleSheet, View, type LayoutChangeEvent, type StyleProp, type TextStyle } from 'react-native';
import { Text } from 'react-native-paper';

type Options = { variant: ComponentProps<typeof Text>['variant']; style?: StyleProp<TextStyle>; inset?: number };

// The first of `candidates` (longest first) that fits on one line, measured as drawn: a narrow screen and the large text of the
// system (the WebView enlarges the font, not the boxes) both count. `onLayout` goes on the box that holds the text, `inset` is the
// part of that box the text cannot use, `probes` are the invisible copies to render inside a positioned box. `fits` is false when even
// the last candidate is too wide. Until measured, the first one is shown.
export function useFittingText(candidates: readonly string[], { variant, style, inset = 0 }: Options) {
  const [room, setRoom] = useState<number | null>(null);
  const [widths, setWidths] = useState<Readonly<Record<string, number>>>({});
  const index = candidates.findIndex((text) => room === null || widths[text] === undefined || widths[text]! <= room - inset);
  const probes = <View aria-hidden style={styles.clip} pointerEvents="none">
    {candidates.map((text) => <Text key={text} variant={variant} style={[style, styles.probe]} onLayout={(event) => {
      const width = Math.ceil(event.nativeEvent.layout.width);
      setWidths((previous) => (previous[text] === width ? previous : { ...previous, [text]: width }));
    }}>{text}</Text>)}
  </View>;
  return {
    text: candidates[index < 0 ? candidates.length - 1 : index]!, fits: index >= 0, probes,
    onLayout: (event: LayoutChangeEvent) => setRoom(event.nativeEvent.layout.width),
  };
}

const styles = StyleSheet.create({
  clip: { position: 'absolute', width: 0, height: 0, overflow: 'hidden', opacity: 0 },
  probe: { position: 'absolute', whiteSpace: 'nowrap' } as object,
});
