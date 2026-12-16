import { StyleSheet, Text, View } from 'react-native';

import { Fonts, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** A soft bubble with a message: a problem (error) or something to know (info). */
export function Notice({ message, tone = 'error' }: { message: string; tone?: 'error' | 'info' }) {
  const theme = useTheme();
  const error = tone === 'error';
  return (
    <View
      accessibilityRole={error ? 'alert' : undefined}
      style={[styles.box, { backgroundColor: error ? theme.dangerSoft : theme.accentSoft }]}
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
    borderRadius: Radius.medium,
    paddingVertical: Spacing.three,
    paddingHorizontal: Spacing.three,
  },
  icon: { fontSize: 18, lineHeight: 22 },
  text: { flex: 1, fontFamily: Fonts.bold, fontSize: 15, lineHeight: 22 },
});
