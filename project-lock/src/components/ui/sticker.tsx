import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/hooks/use-theme';

/** A big emoji on a soft round blob: the friendly picture at the top of a screen. Decorative only. */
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
          borderRadius: size * 0.42,
          backgroundColor: tone === 'pink' ? theme.tintSoft : theme.accentSoft,
          transform: [{ rotate: '-6deg' }],
        },
      ]}
    >
      <Text style={{ fontSize: size * 0.5 }}>{emoji}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  blob: { alignSelf: 'center', alignItems: 'center', justifyContent: 'center' },
});
