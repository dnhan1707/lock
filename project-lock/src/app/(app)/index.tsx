import { router } from 'expo-router';
import { useEffect } from 'react';

import { useAuth } from '@/auth/auth-context';
import { DeletionBanner } from '@/components/deletion-banner';
import { LockEndedNotice } from '@/components/home/lock-ended-notice';
import { LockedHome } from '@/components/home/locked-home';
import { NotificationPrompt } from '@/components/home/notification-prompt';
import { SingleHome } from '@/components/home/single-home';
import { VerifyPhone } from '@/components/home/verify-phone';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { Screen } from '@/components/ui/screen';
import { AppText } from '@/components/ui/text';
import { useMe } from '@/hooks/use-me';
import { linkPath } from '@/links/link';
import { takePendingLink } from '@/links/pending-link';
import { useConnectPhone } from '@/notifications/use-push';

/**
 * Home: the Locked screen when locked, otherwise the Single screen with the invite flow.
 * Accounts that haven't verified their number see only "Verify your phone number" (and Log out).
 */
export default function HomeScreen() {
  const { signOut } = useAuth();
  const me = useMe();
  const unverified = me.data?.phone_verified === false;

  // A link opened while logged out: now that we are logged in (and verified), go answer it.
  const ready = me.data?.phone_verified === true;
  useEffect(() => {
    if (!ready) return;
    const link = takePendingLink();
    if (link) router.push(linkPath(link));
  }, [ready]);
  useConnectPhone(ready);

  const footer = unverified ? (
    <Button title="Log out" variant="secondary" onPress={signOut} />
  ) : (
    <>
      <Button title="Look someone up" variant="secondary" onPress={() => router.push('/lookup')} />
      <Button title="Profile" variant="secondary" onPress={() => router.push('/profile')} />
    </>
  );

  return (
    <Screen footer={footer}>
      {me.data?.deletion && !unverified ? <DeletionBanner deletion={me.data.deletion} /> : null}
      {me.data && !unverified ? <NotificationPrompt /> : null}
      {me.isPending ? (
        <AppText color="textSecondary" center>
          Loading…
        </AppText>
      ) : me.isError ? (
        <>
          <Notice message={me.error.message} />
          <Button title="Try again" variant="secondary" onPress={() => me.refetch()} />
        </>
      ) : unverified ? (
        <VerifyPhone me={me.data} />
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
