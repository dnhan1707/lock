/**
 * Opened from an "end it together" link (projectlock://breakup/<token>). Like the invite screen, it is
 * reachable logged in or out: logged out, it remembers the link and sends you to sign in first.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { isApiError } from '@/api/client';
import type { BreakupViewResponse } from '@/api/types';
import { useAuth } from '@/auth/auth-context';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Notice } from '@/components/ui/notice';
import { Screen } from '@/components/ui/screen';
import { Spacing } from '@/constants/theme';
import { useAgreeBreakup, useBreakupView, useDeclineBreakup } from '@/hooks/use-breakups';
import { useTheme } from '@/hooks/use-theme';
import { setPendingLink } from '@/links/pending-link';

export default function BreakupRoute() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const { status } = useAuth();

  useEffect(() => {
    if (status === 'signedOut') {
      setPendingLink({ kind: 'breakup', token });
      router.replace('/welcome');
    }
  }, [status, token]);

  if (status !== 'signedIn') return null;
  return <BreakupScreen token={token} />;
}

const goHome = () => router.replace('/');

function BreakupScreen({ token }: { token: string }) {
  const theme = useTheme();
  const view = useBreakupView(token);
  const agree = useAgreeBreakup(token);
  const decline = useDeclineBreakup(token);
  const [confirming, setConfirming] = useState(false);

  if (view.isPending) {
    return (
      <Screen centered>
        <Text style={{ color: theme.textSecondary }}>Loading…</Text>
      </Screen>
    );
  }

  if (view.isError) {
    const notFound = isApiError(view.error, 'BREAKUP_LINK_NOT_FOUND');
    return (
      <Screen centered footer={<Button title="Go home" variant="secondary" onPress={goHome} />}>
        <Notice message={notFound ? 'This link is not valid.' : view.error.message} />
        {notFound ? null : <Button title="Try again" variant="secondary" onPress={() => view.refetch()} />}
      </Screen>
    );
  }

  const sender = view.data.sender;

  if (agree.isSuccess) {
    return <Outcome title={`You and ${sender.first_name} ended your lock together.`} />;
  }
  if (decline.isSuccess) {
    return <Outcome title={`You said no. Your lock with ${sender.first_name} continues.`} />;
  }
  if (!view.data.can_agree) {
    return <Outcome title={cannotAgreeMessage(view.data)} />;
  }

  const failed = agree.error ?? decline.error;

  return (
    <Screen centered>
      <Card>
        <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>
          {sender.first_name} wants to end your lock together.
        </Text>
        {failed ? <Notice message={failed.message} /> : null}
        {confirming ? (
          <View style={styles.actions}>
            <Text style={[styles.warning, { color: theme.text }]}>
              This ends your lock with {sender.first_name}. This can&apos;t be undone.
            </Text>
            <Button title="Yes, end it" variant="danger" loading={agree.isPending} onPress={() => agree.mutate()} />
            <Button title="Go back" variant="secondary" disabled={agree.isPending} onPress={() => setConfirming(false)} />
          </View>
        ) : (
          <View style={styles.actions}>
            <Button title="Agree" onPress={() => setConfirming(true)} />
            <Button title="Not now" variant="secondary" loading={decline.isPending} onPress={() => decline.mutate()} />
          </View>
        )}
      </Card>
    </Screen>
  );
}

function cannotAgreeMessage(view: BreakupViewResponse): string {
  switch (view.reason) {
    case 'own_link':
      return 'This is your link. Send it to your partner.';
    case 'not_for_you':
      return "This link isn't for you.";
    case 'lock_ended':
      return 'This lock has already ended.';
    case 'expired':
      return 'This link has expired.';
    case 'closed':
    default:
      return 'This link is no longer valid.';
  }
}

function Outcome({ title }: { title: string }) {
  const theme = useTheme();
  return (
    <Screen centered footer={<Button title="Go home" onPress={goHome} />}>
      <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>
        {title}
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 26, fontWeight: 700, lineHeight: 34 },
  actions: { gap: Spacing.two },
  warning: { fontSize: 17, lineHeight: 24 },
});
