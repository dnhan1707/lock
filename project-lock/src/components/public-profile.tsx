import { StyleSheet, Text, View } from 'react-native';

import type { PublicProfile } from '@/api/types';
import { Avatar } from '@/components/ui/avatar';
import { Card } from '@/components/ui/card';
import { AppText } from '@/components/ui/text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { lastedLabel } from '@/lib/duration';
import { formatDate } from '@/lib/time';

/** What anyone with a person's number sees: name, status, and how long past locks lasted. */
export function PublicProfileCard({ profile }: { profile: PublicProfile }) {
  const theme = useTheme();
  const locked = profile.status === 'locked' && profile.locked_since;
  const count = profile.past_locks.length;
  return (
    <Card tone={locked ? 'pink' : 'plain'}>
      {profile.is_me ? (
        <View style={[styles.mePill, { backgroundColor: theme.accentSoft }]}>
          <AppText variant="label">This is what others see.</AppText>
        </View>
      ) : null}
      <View style={styles.header}>
        <Avatar name={profile.first_name} size={88} />
        <AppText accessibilityRole="header" variant="title" center>
          {profile.first_name} {profile.last_name}
        </AppText>
        <View style={[styles.statusPill, { backgroundColor: theme.surface }]}>
          <Text style={styles.emoji} accessibilityElementsHidden importantForAccessibility="no">
            {locked ? '🔒' : '🌱'}
          </Text>
          <AppText variant="label">
            {locked ? `Locked since ${formatDate(profile.locked_since!)}` : 'Single'}
          </AppText>
        </View>
      </View>

      <AppText variant="heading">
        {count === 0 ? 'No past locks' : `${count} past ${count === 1 ? 'lock' : 'locks'}`}
      </AppText>
      {profile.past_locks.map((past, i) => (
        <View key={i} style={[styles.row, { backgroundColor: theme.backgroundElement }]}>
          <Text style={styles.emoji} accessibilityElementsHidden importantForAccessibility="no">
            ⏱️
          </Text>
          <AppText variant="bodyStrong">{lastedLabel(past.lasted_days)}</AppText>
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { alignItems: 'center', gap: Spacing.two },
  mePill: { alignSelf: 'center', borderRadius: Radius.pill, paddingHorizontal: Spacing.three, paddingVertical: Spacing.one },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderRadius: Radius.medium,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  emoji: { fontSize: 16 },
});
