import { router } from 'expo-router';
import { useEffect } from 'react';
import { Text } from 'react-native';

import { DeletionBanner } from '@/components/deletion-banner';
import { LockEndedNotice } from '@/components/home/lock-ended-notice';
import { LockedHome } from '@/components/home/locked-home';
import { SingleHome } from '@/components/home/single-home';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { Screen } from '@/components/ui/screen';
import { useMe } from '@/hooks/use-me';
import { useTheme } from '@/hooks/use-theme';
import { linkPath } from '@/links/link';
import { takePendingLink } from '@/links/pending-link';

/** Home: the Locked screen when locked, otherwise the Single screen with the invite flow. */
export default function HomeScreen() {
  const theme = useTheme();
  const me = useMe();

  // A link opened while logged out: now that we are logged in, go answer it.
  useEffect(() => {
    const link = takePendingLink();
    if (link) router.push(linkPath(link));
  }, []);

  return (
    <Screen footer={<Button title="Profile" variant="secondary" onPress={() => router.push('/profile')} />}>
      {me.data?.deletion ? <DeletionBanner deletion={me.data.deletion} /> : null}
      {me.isPending ? (
        <Text style={{ color: theme.textSecondary }}>Loading…</Text>
      ) : me.isError ? (
        <>
          <Notice message={me.error.message} />
          <Button title="Try again" variant="secondary" onPress={() => me.refetch()} />
        </>
      ) : me.data.lock ? (
        <LockedHome me={me.data} lock={me.data.lock} />
      ) : me.data.lock_ended_notice ? (
        <LockEndedNotice entry={me.data.lock_ended_notice} />
      ) : (
        <SingleHome me={me.data} />
      )}
    </Screen>
  );
}
