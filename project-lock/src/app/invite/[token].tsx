/**
 * Opened from an invite link (projectlock://invite/<token>). This route is reachable whether or not you
 * are logged in: logged out, it remembers the token and sends you to sign in first (version1.md, step 4).
 */
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { isApiError } from '@/api/client';
import type { InviteViewResponse, UserSummary } from '@/api/types';
import { useAuth } from '@/auth/auth-context';
import { Button } from '@/components/ui/button';
import { Avatar } from '@/components/ui/avatar';
import { Card } from '@/components/ui/card';
import { Notice } from '@/components/ui/notice';
import { Screen } from '@/components/ui/screen';
import { Sticker } from '@/components/ui/sticker';
import { AppText } from '@/components/ui/text';
import { Spacing } from '@/constants/theme';
import { useAcceptInvite, useDeclineInvite, useInviteView } from '@/hooks/use-invites';
import { useMe } from '@/hooks/use-me';
import { setPendingLink } from '@/links/pending-link';

export default function InviteRoute() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const { status } = useAuth();

  useEffect(() => {
    if (status === 'signedOut') {
      setPendingLink({ kind: 'invite', token });
      router.replace('/welcome');
    }
  }, [status, token]);

  if (status !== 'signedIn') return null;
  return <InviteScreen token={token} />;
}

const goHome = () => router.replace('/');

function InviteScreen({ token }: { token: string }) {
  const view = useInviteView(token);
  const accept = useAcceptInvite(token);
  const decline = useDeclineInvite(token);
  const me = useMe();
  const [confirming, setConfirming] = useState(false);

  if (view.isPending) {
    return (
      <Screen centered>
        <AppText color="textSecondary" center>
          Loading invite…
        </AppText>
      </Screen>
    );
  }

  if (view.isError) {
    const notFound = isApiError(view.error, 'INVITE_NOT_FOUND');
    return (
      <Screen centered footer={<Button title="Go home" variant="secondary" onPress={goHome} />}>
        <Notice message={notFound ? 'This invite link is not valid.' : view.error.message} />
        {notFound ? null : <Button title="Try again" variant="secondary" onPress={() => view.refetch()} />}
      </Screen>
    );
  }

  const invite = view.data;
  const sender = invite.sender;

  // Accepting raced with something else and the server says we are already locked.
  if (isApiError(accept.error, 'ALREADY_LOCKED')) {
    const partner = (accept.error.details as { partner?: UserSummary } | null)?.partner;
    return <Outcome title={alreadyLockedMessage(partner)} locked />;
  }

  if (decline.isSuccess) {
    return <Outcome emoji="🙅" title={`You declined ${sender.first_name}'s invite.`} />;
  }

  if (!invite.can_accept && invite.reason === 'you_are_locked') {
    return <Outcome title={alreadyLockedMessage(me.data?.lock?.partner)} locked />;
  }

  if (!invite.can_accept) {
    return <Outcome title={cannotAcceptMessage(invite)} />;
  }

  return (
    <Screen centered>
      <Card tone="pink">
        <View style={styles.sender}>
          <Avatar name={sender.first_name} size={96} />
        </View>
        <AppText accessibilityRole="header" variant="title" center>
          {sender.first_name} {sender.last_name} wants to lock in with you.
        </AppText>

        {accept.isError || decline.isError ? (
          <Notice message={(accept.error ?? decline.error)?.message ?? ''} />
        ) : null}

        {confirming ? (
          <View style={styles.actions}>
            <AppText center>Locking is permanent. You can only be locked with one person. Are you sure?</AppText>
            <AppText variant="small" color="textSecondary" center>
              📸 While you&apos;re locked, your photo shows on each other&apos;s profile. You can turn this off on
              your profile.
            </AppText>
            <Button title="Yes, lock in" loading={accept.isPending} onPress={() => accept.mutate(undefined, { onSuccess: goHome })} />
            <Button title="Go back" variant="ghost" disabled={accept.isPending} onPress={() => setConfirming(false)} />
          </View>
        ) : (
          <View style={styles.actions}>
            <Button title="Accept" onPress={() => setConfirming(true)} />
            <Button title="Decline" variant="secondary" loading={decline.isPending} onPress={() => decline.mutate()} />
          </View>
        )}
      </Card>
    </Screen>
  );
}

function alreadyLockedMessage(partner: UserSummary | undefined): string {
  return partner ? `You're already locked with ${partner.first_name}.` : "You're already locked.";
}

function cannotAcceptMessage(invite: InviteViewResponse): string {
  const name = invite.sender.first_name;
  switch (invite.reason) {
    case 'own_invite':
      return 'This is your invite. Send it to the person you want to lock in with.';
    case 'deletion_pending':
      return 'Your account is scheduled for deletion. Cancel the deletion on your profile to lock in.';
    case 'expired':
      return `This invite has expired. Ask ${name} to send a new one.`;
    case 'sender_is_locked':
      return 'This invite is no longer available.';
    case 'closed':
    default:
      return 'This invite is no longer valid.';
  }
}

/** A final message. `locked`: you are locked, so the way out leads to your Locked screen. */
function Outcome({ title, locked = false, emoji }: { title: string; locked?: boolean; emoji?: string }) {
  return (
    <Screen centered footer={<Button title={locked ? 'See your lock' : 'Go home'} onPress={goHome} />}>
      <Sticker emoji={emoji ?? (locked ? '🔒' : '💌')} size={120} />
      <AppText accessibilityRole="header" variant="title" center>
        {title}
      </AppText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  sender: { alignItems: 'center' },
  actions: { gap: Spacing.two },
});
