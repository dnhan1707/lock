import { StyleSheet, Text, View } from 'react-native';

import { AvatarColors, Fonts } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** A round bubble with someone's initial, in a pastel picked from their name. */
export function Avatar({ name, size = 72 }: { name: string; size?: number }) {
  const theme = useTheme();
  const color = AvatarColors[hash(name) % AvatarColors.length];
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no"
      style={[
        styles.bubble,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: color, borderColor: theme.surface },
      ]}
    >
      <Text style={[styles.initial, { fontSize: size * 0.42 }]}>{(name.trim()[0] ?? '?').toUpperCase()}</Text>
    </View>
  );
}

function hash(text: string): number {
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}

const styles = StyleSheet.create({
  bubble: { alignItems: 'center', justifyContent: 'center', borderWidth: 3 },
  initial: { fontFamily: Fonts.black, color: '#2B1B1E' },
});
