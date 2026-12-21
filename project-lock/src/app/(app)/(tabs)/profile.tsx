/** Profile: who you are, your lock status, your history, and the account actions (versions/version2.md, step 4). */
import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import type { HistoryEntry, MeResponse } from '@/api/types';
import { useAuth } from '@/auth/auth-context';
import { DeletionBanner } from '@/components/deletion-banner';
import { PhotoSettings } from '@/components/photo-settings';
import { ProfileFace } from '@/components/profile-face';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { Screen } from '@/components/ui/screen';
import { AppText } from '@/components/ui/text';
import { Radius, Spacing } from '@/constants/theme';
import { useHistory } from '@/hooks/use-breakups';
import { useMe } from '@/hooks/use-me';
import { useTheme } from '@/hooks/use-theme';
import { historyLine } from '@/lib/lock-text';
import { formatDate, joinedLabel } from '@/lib/time';

export default function ProfileScreen() {
  const theme = useTheme();
  const { signOut } = useAuth();
  const me = useMe();

  if (me.isPending) {
    return (
      <Screen>
        <AppText color="textSecondary" center>
          Loading…
        </AppText>
      </Screen>
    );
  }
  if (me.isError) {
    return (
      <Screen>
        <Notice message={me.error.message} />
        <Button title="Try again" variant="secondary" onPress={() => me.refetch()} />
      </Screen>
    );
  }

  return (
    <Screen
      footer={
        <>
          {me.data.deletion ? null : (
            <Button title="Delete account" variant="ghost" onPress={() => router.push('/delete-account')} />
          )}
          <Button title="Log out" variant="secondary" onPress={signOut} />
        </>
      }
    >
      <View style={styles.container}>
        <View style={styles.header}>
          <ProfileFace me={me.data} />
          <AppText accessibilityRole="header" variant="title" center>
            {me.data.first_name} {me.data.last_name}
          </AppText>
          <AppText color="textSecondary" center>
            {me.data.phone}
          </AppText>
          <AppText variant="small" color="textSecondary" center>
            {joinedLabel(me.data.created_at)}
          </AppText>
          <View style={[styles.statusPill, { backgroundColor: me.data.lock ? theme.tintSoft : theme.backgroundElement }]}>
            <Text style={styles.statusEmoji} accessibilityElementsHidden importantForAccessibility="no">
              {me.data.lock ? '🔒' : '🌱'}
            </Text>
            <AppText variant="label">{statusLine(me.data)}</AppText>
          </View>
        </View>
        {me.data.deletion ? <DeletionBanner deletion={me.data.deletion} /> : null}
        <View style={styles.privacy}>
          <AppText variant="small" color="textSecondary" center>
            Anyone with your number can see your status and how long your past locks lasted.
            {me.data.lock ? ' While locked, they see your partner\'s face.' : ''}
          </AppText>
          <Button
            title="See what others see"
            variant="ghost"
            onPress={() => router.navigate({ pathname: '/lookup', params: { phone: me.data.phone } })}
          />
        </View>
        <PhotoSettings me={me.data} />
        <History />
      </View>
    </Screen>
  );
}

function statusLine(me: MeResponse): string {
  return me.lock
    ? `Locked with ${me.lock.partner.first_name} since ${formatDate(me.lock.locked_at)}`
    : 'Single';
}

function History() {
  const history = useHistory();

  return (
    <View style={styles.history}>
      <AppText accessibilityRole="header" variant="heading">
        History
      </AppText>
      {history.isPending ? (
        <AppText color="textSecondary">Loading…</AppText>
      ) : history.isError ? (
        <Notice message={history.error.message} />
      ) : history.data.length === 0 ? (
        <AppText color="textSecondary">No locks yet.</AppText>
      ) : (
        history.data.map((entry) => <HistoryRow key={entry.relationship_id} entry={entry} />)
      )}
    </View>
  );
}

const DAY_MS = 24 * 60 * 60 * 1000;

function HistoryRow({ entry }: { entry: HistoryEntry }) {
  const theme = useTheme();
  const dates = entry.ended_at
    ? `${formatDate(entry.locked_at)} – ${formatDate(entry.ended_at)} · ${lasted(entry.locked_at, entry.ended_at)}`
    : `Since ${formatDate(entry.locked_at)}`;
  return (
    <View style={[styles.row, { backgroundColor: theme.surface, shadowColor: theme.shadow }]}>
      <View style={[styles.rowIcon, { backgroundColor: entry.ended_at ? theme.backgroundElement : theme.tintSoft }]}>
        <Text style={styles.rowEmoji} accessibilityElementsHidden importantForAccessibility="no">
          {entry.ended_at ? (entry.ended_by === 'both' ? '🕊️' : '💔') : '🔒'}
        </Text>
      </View>
      <View style={styles.rowText}>
        <AppText variant="bodyStrong">{historyLine(entry)}</AppText>
        <AppText variant="small" color="textSecondary">
          {dates}
        </AppText>
      </View>
    </View>
  );
}

function lasted(from: string, to: string): string {
  const days = Math.floor((new Date(to).getTime() - new Date(from).getTime()) / DAY_MS);
  if (days < 1) return 'less than a day';
  return `${days} ${days === 1 ? 'day' : 'days'}`;
}

const styles = StyleSheet.create({
  container: { gap: Spacing.four },
  header: { alignItems: 'center', gap: Spacing.two },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    marginTop: Spacing.one,
  },
  statusEmoji: { fontSize: 16 },
  privacy: { gap: Spacing.one },
  history: { gap: Spacing.three },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    borderRadius: Radius.medium,
    padding: Spacing.three,
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 1,
  },
  rowIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  rowEmoji: { fontSize: 20 },
  rowText: { flex: 1, gap: Spacing.half },
});
