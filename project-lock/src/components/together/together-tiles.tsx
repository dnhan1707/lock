/** The two doors on the locked home: 🎁 Wishlists and 📝 Our list (versions/version5.md). */
import { router, type Href } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppText } from '@/components/ui/text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export function TogetherTiles({ partnerName }: { partnerName: string }) {
  return (
    <View style={styles.row}>
      <Tile emoji="🎁" title="Wishlists" subtitle={`Yours & ${partnerName}'s`} href="/wishlist" tone="pink" />
      <Tile emoji="📝" title="Our list" subtitle="Things to do together" href="/our-list" tone="yellow" />
    </View>
  );
}

function Tile({ emoji, title, subtitle, href, tone }: { emoji: string; title: string; subtitle: string; href: Href; tone: 'pink' | 'yellow' }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={() => router.push(href)}
      style={({ pressed }) => [
        styles.tile,
        {
          backgroundColor: tone === 'pink' ? theme.tintSoft : theme.accentSoft,
          shadowColor: theme.shadow,
          transform: [{ scale: pressed ? 0.97 : 1 }],
        },
      ]}
    >
      <Text style={styles.emoji}>{emoji}</Text>
      <AppText variant="heading">{title}</AppText>
      <AppText variant="small" color="textSecondary">
        {subtitle}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: Spacing.three },
  tile: {
    flex: 1,
    borderRadius: Radius.large,
    padding: Spacing.three,
    gap: Spacing.one,
    shadowOpacity: 0.08,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 5 },
    elevation: 2,
  },
  emoji: { fontSize: 34, marginBottom: Spacing.one },
});
