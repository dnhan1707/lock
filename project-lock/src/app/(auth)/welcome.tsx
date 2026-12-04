import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export default function WelcomeScreen() {
  const theme = useTheme();
  return (
    <Screen
      centered
      footer={
        <>
          <Button title="Create account" onPress={() => router.push('/sign-up')} />
          <Button title="I already have an account" variant="secondary" onPress={() => router.push('/sign-in')} />
        </>
      }
    >
      <View style={styles.hero}>
        <Text style={styles.icon} accessibilityElementsHidden importantForAccessibility="no">
          🔒
        </Text>
        <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>
          Lock
        </Text>
        <Text style={[styles.tagline, { color: theme.textSecondary }]}>
          Lock in with your person. One partner, for real.
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: Spacing.two },
  icon: { fontSize: 64 },
  title: { fontSize: 44, fontWeight: 700 },
  tagline: { fontSize: 18, lineHeight: 26, textAlign: 'center' },
});
