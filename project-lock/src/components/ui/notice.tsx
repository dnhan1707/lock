import { StyleSheet, Text, View } from 'react-native';

import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** A boxed message, for form-level errors or information. */
export function Notice({ message, tone = 'error' }: { message: string; tone?: 'error' | 'info' }) {
  const theme = useTheme();
  const color = tone === 'error' ? theme.danger : theme.textSecondary;
  return (
    <View
      accessibilityRole={tone === 'error' ? 'alert' : undefined}
      style={[styles.box, { borderColor: color, backgroundColor: theme.backgroundElement }]}
    >
      <Text style={[styles.text, { color: tone === 'error' ? color : theme.text }]}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: Radius.small, padding: Spacing.three },
  text: { fontSize: 15, lineHeight: 21 },
});
