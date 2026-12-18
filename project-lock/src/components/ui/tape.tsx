import { StyleSheet, View, type ViewStyle } from 'react-native';

import { TapeColors } from '@/constants/theme';

/** A strip of washi tape holding a card to the page. Decorative only. */
export function Tape({ color = 0, side = 'center', tilt = -4 }: { color?: number; side?: 'left' | 'center' | 'right'; tilt?: number }) {
  const place: ViewStyle = side === 'center' ? { left: '50%', marginLeft: -36 } : side === 'left' ? { left: 18 } : { right: 18 };
  return (
    <View
      testID="tape"
      accessibilityElementsHidden
      importantForAccessibility="no"
      pointerEvents="none"
      style={[styles.tape, place, { backgroundColor: TapeColors[color % TapeColors.length], transform: [{ rotate: `${tilt}deg` }] }]}
    />
  );
}

const styles = StyleSheet.create({
  tape: { position: 'absolute', top: -11, width: 72, height: 22, zIndex: 1 },
});
