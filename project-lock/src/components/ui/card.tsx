import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** A soft, rounded panel that floats a little above the background. */
export function Card({ children, tone = 'plain' }: { children: ReactNode; tone?: 'plain' | 'pink' | 'yellow' }) {
  const theme = useTheme();
  const backgroundColor = { plain: theme.surface, pink: theme.tintSoft, yellow: theme.accentSoft }[tone];
  return <View style={[styles.card, { backgroundColor, shadowColor: theme.shadow }]}>{children}</View>;
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radius.large,
    padding: Spacing.four,
    gap: Spacing.three,
    shadowOpacity: 0.08,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 6 },
    elevation: 2,
  },
});
