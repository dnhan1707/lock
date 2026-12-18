/** "Right now" on the locked home (versions/version5.md, part 1): your partner's status, and yours. */
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { LockInfo } from '@/api/types';
import { Card } from '@/components/ui/card';
import { Pencil, PencilLine } from '@/components/ui/pencil';
import { AppText } from '@/components/ui/text';
import { Spacing } from '@/constants/theme';
import { useClearMood } from '@/hooks/use-together';
import { useTheme } from '@/hooks/use-theme';
import { agoLabel, useNow } from '@/lib/time';
import { moodChoice } from '@/lib/together';

export function RightNowCard({ lock }: { lock: LockInfo }) {
  const theme = useTheme();
  const now = useNow(60_000);
  const clear = useClearMood();
  const partner = lock.partner.first_name;
  const theirs = lock.partner_mood ? moodChoice(lock.partner_mood.mood) : null;
  const mine = lock.my_mood ? moodChoice(lock.my_mood.mood) : null;

  return (
    <Card tone="yellow">
      <AppText variant="hand" color="textSecondary">
        right now…
      </AppText>
      {theirs && lock.partner_mood ? (
        <View style={styles.theirs} accessible accessibilityLabel={`${partner}: ${theirs.label}`}>
          <View style={styles.bigBubble}>
            <Pencil seed={theirs.key} stroke={theme.border} fill={theme.surface} radius={18} />
            <Text style={styles.bigEmoji}>{theirs.emoji}</Text>
          </View>
          <View style={styles.flex}>
            <AppText variant="heading">
              {partner} · {theirs.label}
            </AppText>
            {lock.partner_mood.note ? <AppText variant="hand">“{lock.partner_mood.note}”</AppText> : null}
            <AppText variant="small" color="textSecondary">
              {agoLabel(lock.partner_mood.set_at, now)}
            </AppText>
          </View>
        </View>
      ) : (
        <View style={styles.theirs}>
          <View style={styles.bigBubble}>
            <Pencil seed="none" stroke={theme.border} fill={theme.surface} radius={18} />
            <Text style={styles.bigEmoji}>💭</Text>
          </View>
          <AppText color="textSecondary" style={styles.flex}>
            {partner} hasn&apos;t shared lately.
          </AppText>
        </View>
      )}

      {/* A dashed pencil line between theirs and yours. */}
      <View style={styles.divider}>
        <PencilLine color={theme.border} dashed seed="right-now" />
      </View>
      <View style={styles.mine}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={mine ? `Change your status, now ${mine.label}` : 'Set your status'}
          onPress={() => router.push('/mood')}
          style={styles.mineButton}
        >
          <Text style={styles.smallEmoji}>{mine ? mine.emoji : '✨'}</Text>
          <AppText variant="bodyStrong" style={styles.flex}>
            {mine ? `You · ${mine.label}` : 'Set yours'}
          </AppText>
          <AppText variant="label" color="tint">
            {mine ? 'Change' : 'Pick'}
          </AppText>
        </Pressable>
        {mine ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Clear your status" onPress={() => clear.mutate()} hitSlop={8}>
            <AppText variant="label" color="textSecondary">
              Clear
            </AppText>
          </Pressable>
        ) : null}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  theirs: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  bigBubble: { width: 72, height: 72, alignItems: 'center', justifyContent: 'center' },
  bigEmoji: { fontSize: 38 },
  smallEmoji: { fontSize: 22 },
  mine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  divider: { height: 6 },
  mineButton: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
});
