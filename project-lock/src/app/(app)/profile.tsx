/** Profile: who you are, your lock status, your history, and the account actions (versions/version2.md, step 4). */
import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import type { HistoryEntry, MeResponse } from '@/api/types';
import { useAuth } from '@/auth/auth-context';
import { DeletionBanner } from '@/components/deletion-banner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Notice } from '@/components/ui/notice';
import { Screen } from '@/components/ui/screen';
import { Spacing } from '@/constants/theme';
import { useHistory } from '@/hooks/use-breakups';
import { useMe } from '@/hooks/use-me';
import { useTheme } from '@/hooks/use-theme';
import { historyLine } from '@/lib/lock-text';
import { formatDate } from '@/lib/time';

export default function ProfileScreen() {
  const theme = useTheme();
  const { signOut } = useAuth();
  const me = useMe();

  if (me.isPending) {
    return (
      <Screen>
        <Text style={{ color: theme.textSecondary }}>Loading…</Text>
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
            <Button title="Delete account" variant="secondary" onPress={() => router.push('/delete-account')} />
          )}
          <Button title="Log out" variant="secondary" onPress={signOut} />
        </>
      }
    >
      <View style={styles.container}>
        <View>
          <Text accessibilityRole="header" style={[styles.name, { color: theme.text }]}>
            {me.data.first_name} {me.data.last_name}
          </Text>
          <Text style={[styles.muted, { color: theme.textSecondary }]}>{me.data.phone}</Text>
        </View>
        {me.data.deletion ? <DeletionBanner deletion={me.data.deletion} /> : null}
        <Text style={[styles.status, { color: theme.text }]}>{statusLine(me.data)}</Text>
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
  const theme = useTheme();
  const history = useHistory();

  return (
    <View style={styles.history}>
      <Text accessibilityRole="header" style={[styles.sectionTitle, { color: theme.text }]}>
        History
      </Text>
      {history.isPending ? (
        <Text style={{ color: theme.textSecondary }}>Loading…</Text>
      ) : history.isError ? (
        <Notice message={history.error.message} />
      ) : history.data.length === 0 ? (
        <Text style={[styles.muted, { color: theme.textSecondary }]}>No locks yet.</Text>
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
    <Card>
      <Text style={[styles.rowTitle, { color: theme.text }]}>{historyLine(entry)}</Text>
      <Text style={[styles.muted, { color: theme.textSecondary }]}>{dates}</Text>
    </Card>
  );
}

function lasted(from: string, to: string): string {
  const days = Math.floor((new Date(to).getTime() - new Date(from).getTime()) / DAY_MS);
  if (days < 1) return 'less than a day';
  return `${days} ${days === 1 ? 'day' : 'days'}`;
}

const styles = StyleSheet.create({
  container: { gap: Spacing.four },
  name: { fontSize: 30, fontWeight: 700 },
  status: { fontSize: 18, fontWeight: 600 },
  history: { gap: Spacing.two },
  sectionTitle: { fontSize: 20, fontWeight: 700 },
  rowTitle: { fontSize: 17, fontWeight: 600 },
  muted: { fontSize: 15 },
});
