import { StyleSheet, Text, View } from 'react-native';

import { PaperShadow, Wobbly } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** A big emoji on a little sticky note, pencil-outlined: the friendly picture at the top of a screen. Decorative only. */
export function Sticker({ emoji, size = 120, tone = 'pink' }: { emoji: string; size?: number; tone?: 'pink' | 'yellow' }) {
  const theme = useTheme();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no"
      style={[
        styles.blob,
        {
          width: size,
          height: size,
          backgroundColor: tone === 'pink' ? theme.tintSoft : theme.accentSoft,
          borderColor: theme.border,
          shadowColor: theme.shadow,
          transform: [{ rotate: '-5deg' }],
        },
      ]}
    >
      <Text style={{ fontSize: size * 0.5 }}>{emoji}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  blob: { alignSelf: 'center', alignItems: 'center', justifyContent: 'center', borderWidth: 2, ...Wobbly.a, ...PaperShadow },
});
