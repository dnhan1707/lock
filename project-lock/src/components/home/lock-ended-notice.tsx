import { StyleSheet, Text } from 'react-native';

import type { HistoryEntry } from '@/api/types';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Spacing } from '@/constants/theme';
import { useDismissLockEndedNotice } from '@/hooks/use-breakups';
import { useTheme } from '@/hooks/use-theme';
import { lockEndedMessage } from '@/lib/lock-text';

/** Shown once after the partner ended the lock (v2 has no push, so this is how they find out). */
export function LockEndedNotice({ entry }: { entry: HistoryEntry }) {
  const theme = useTheme();
  const dismiss = useDismissLockEndedNotice();
  return (
    <Card>
      <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>
        {lockEndedMessage(entry)}
      </Text>
      <Text style={[styles.body, { color: theme.textSecondary }]}>
        It&apos;s saved in your history. You can lock in with someone whenever you&apos;re ready.
      </Text>
      <Button title="OK" loading={dismiss.isPending} onPress={() => dismiss.mutate(entry.relationship_id)} />
    </Card>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 24, fontWeight: 700, lineHeight: 32 },
  body: { fontSize: 17, lineHeight: 24, marginBottom: Spacing.two },
});
