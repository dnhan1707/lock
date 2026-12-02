import { StyleSheet, Text, View } from 'react-native';

import type { LockInfo, MeResponse } from '@/api/types';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Notice } from '@/components/ui/notice';
import { Spacing } from '@/constants/theme';
import { useDevUnlock } from '@/hooks/use-invites';
import { useTheme } from '@/hooks/use-theme';
import { formatDate, lockedForLabel, useNow } from '@/lib/time';

/** The Locked home: both people see this same screen (version1.md, step 6). */
export function LockedHome({ me, lock }: { me: MeResponse; lock: LockInfo }) {
  const theme = useTheme();
  const now = useNow(60_000);
  const unlock = useDevUnlock();

  return (
    <View style={styles.container}>
      <Card>
        <Text style={styles.lockIcon} accessibilityElementsHidden importantForAccessibility="no">
          🔒
        </Text>
        <Text accessibilityRole="header" style={[styles.names, { color: theme.text }]}>
          {me.first_name} & {lock.partner.first_name}
        </Text>
        <Text style={[styles.counter, { color: theme.tint }]}>{lockedForLabel(lock.locked_at, now)}</Text>
        <Text style={[styles.since, { color: theme.textSecondary }]}>Since {formatDate(lock.locked_at)}</Text>
      </Card>

      {__DEV__ ? (
        <View style={styles.dev}>
          <Text style={[styles.devLabel, { color: theme.textSecondary }]}>Development only</Text>
          {unlock.isError ? <Notice message={unlock.error.message} /> : null}
          <Button
            title="Unlock (dev)"
            variant="secondary"
            loading={unlock.isPending}
            onPress={() => unlock.mutate()}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: Spacing.five },
  lockIcon: { fontSize: 48, textAlign: 'center' },
  names: { fontSize: 30, fontWeight: 700, textAlign: 'center' },
  counter: { fontSize: 20, fontWeight: 600, textAlign: 'center' },
  since: { fontSize: 15, textAlign: 'center' },
  dev: { gap: Spacing.two },
  devLabel: { fontSize: 13, textAlign: 'center' },
});
