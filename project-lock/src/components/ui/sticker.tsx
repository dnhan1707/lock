import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/hooks/use-theme';

import { Pencil } from './pencil';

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
          transform: [{ rotate: '-5deg' }],
        },
      ]}
    >
      <Pencil
        seed={emoji}
        stroke={theme.border}
        fill={tone === 'pink' ? theme.tintSoft : theme.accentSoft}
        shadow={theme.shadow}
        radius={24}
        double
      />
      <Text style={{ fontSize: size * 0.5 }}>{emoji}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  blob: { alignSelf: 'center', alignItems: 'center', justifyContent: 'center' },
});
