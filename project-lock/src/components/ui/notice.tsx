import { StyleSheet, Text, View } from 'react-native';

import { Fonts, PaperShadow, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** A note stuck on the page: a problem (error, pink-red) or something to know (info, yellow). */
export function Notice({ message, tone = 'error' }: { message: string; tone?: 'error' | 'info' }) {
  const theme = useTheme();
  const error = tone === 'error';
  return (
    <View
      accessibilityRole={error ? 'alert' : undefined}
      style={[styles.box, { backgroundColor: error ? theme.dangerSoft : theme.accentSoft, shadowColor: theme.shadow }]}
    >
      <Text style={styles.icon} accessibilityElementsHidden importantForAccessibility="no">
        {error ? '😬' : '💌'}
      </Text>
      <Text style={[styles.text, { color: error ? theme.danger : theme.text }]}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.two,
    borderRadius: 3,
    transform: [{ rotate: '-0.5deg' }],
    ...PaperShadow,
    paddingVertical: Spacing.three,
    paddingHorizontal: Spacing.three,
  },
  icon: { fontSize: 18, lineHeight: 22 },
  text: { flex: 1, fontFamily: Fonts.bold, fontSize: 15, lineHeight: 22 },
});
