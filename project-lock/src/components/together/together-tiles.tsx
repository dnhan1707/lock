/** The two doors on the locked home: 🎁 Wishlists and 📝 Our list (versions/version5.md). */
import { router, type Href } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppText } from '@/components/ui/text';
import { Tape } from '@/components/ui/tape';
import { PaperShadow, Spacing } from '@/constants/theme';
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
          backgroundColor: tone === 'pink' ? theme.tintSoft : theme.mint,
          shadowColor: theme.shadow,
          // Two sticky notes, stuck on a little crooked.
          transform: [{ rotate: tone === 'pink' ? '-2deg' : '1.6deg' }, { scale: pressed ? 0.97 : 1 }],
        },
      ]}
    >
      <Tape color={tone === 'pink' ? 1 : 2} tilt={tone === 'pink' ? -5 : 4} />
      <Text style={styles.emoji}>{emoji}</Text>
      <AppText variant="heading">{title}</AppText>
      <AppText variant="small" color="textSecondary" center>
        {subtitle}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: Spacing.three },
  tile: {
    flex: 1,
    borderRadius: 3,
    padding: Spacing.three,
    paddingTop: Spacing.four,
    gap: Spacing.one,
    alignItems: 'center',
    ...PaperShadow,
  },
  emoji: { fontSize: 34, marginBottom: Spacing.one },
});
