import { useState } from 'react';
import { Platform, Share, StyleSheet, Text, View } from 'react-native';

import type { LockInfo, MeResponse, MyBreakupRequest } from '@/api/types';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Notice } from '@/components/ui/notice';
import { Spacing } from '@/constants/theme';
import {
  useCancelBreakupRequest,
  useCreateBreakupRequest,
  useCreatedBreakupRequest,
  useCurrentBreakupRequest,
  useEndLock,
} from '@/hooks/use-breakups';
import { useTheme } from '@/hooks/use-theme';
import { formatDate, lockedForLabel, timeLeftLabel, useNow } from '@/lib/time';

/** The Locked home: both people see this (version1.md step 6), plus the ways to end it (version2.md). */
export function LockedHome({ me, lock }: { me: MeResponse; lock: LockInfo }) {
  const theme = useTheme();
  const now = useNow(60_000);
  const request = useCurrentBreakupRequest(true);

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

      <EndLock partnerName={lock.partner.first_name} request={request.data ?? null} />
    </View>
  );
}

function EndLock({ partnerName, request }: { partnerName: string; request: MyBreakupRequest | null }) {
  const theme = useTheme();
  const end = useEndLock();
  const ask = useCreateBreakupRequest();
  const [confirming, setConfirming] = useState(false);

  if (request?.status === 'pending' && request.created_by_me) {
    return <WaitingForPartner partnerName={partnerName} request={request} />;
  }

  if (confirming) {
    return (
      <Card>
        <Text style={[styles.cardTitle, { color: theme.text }]}>End your lock with {partnerName}?</Text>
        <Text style={[styles.body, { color: theme.textSecondary }]}>
          {partnerName} will be told. This can&apos;t be undone.
        </Text>
        {end.isError ? <Notice message={end.error.message} /> : null}
        <Button title="End lock" variant="danger" loading={end.isPending} onPress={() => end.mutate()} />
        <Button title="Cancel" variant="secondary" disabled={end.isPending} onPress={() => setConfirming(false)} />
      </Card>
    );
  }

  return (
    <View style={styles.actions}>
      {request?.status === 'pending' && !request.created_by_me ? (
        <Notice tone="info" message={`${partnerName} asked to end your lock together. Open the link they sent you.`} />
      ) : null}
      {request?.status === 'declined' && request.created_by_me ? (
        <Notice tone="info" message={`${partnerName} didn't agree to end the lock together.`} />
      ) : null}
      {ask.isError ? <Notice message={ask.error.message} /> : null}
      <Button title="End lock together" variant="secondary" loading={ask.isPending} onPress={() => ask.mutate()} />
      <Button title="End lock" variant="secondary" onPress={() => setConfirming(true)} />
    </View>
  );
}

/** My "end together" request is open: share the link, wait for the partner, or cancel. */
function WaitingForPartner({ partnerName, request }: { partnerName: string; request: MyBreakupRequest }) {
  const theme = useTheme();
  const now = useNow(30_000);
  const created = useCreatedBreakupRequest();
  const ask = useCreateBreakupRequest();
  const cancel = useCancelBreakupRequest();
  // The share link exists only on the device that created it (the server keeps a hash).
  const link = created?.id === request.id ? created.link : null;

  async function share() {
    if (!link) return;
    try {
      await Share.share({ message: `Let's end our lock together: ${link}` });
    } catch {
      // Sharing is unavailable (some browsers): the link is shown on screen to copy instead.
    }
  }

  return (
    <Card>
      <Text style={[styles.cardTitle, { color: theme.text }]}>Waiting for {partnerName} to agree</Text>
      <Text style={[styles.body, { color: theme.textSecondary }]}>{timeLeftLabel(request.expires_at, now)}</Text>
      {link ? (
        <>
          <Text selectable testID="breakup-link" style={[styles.link, { color: theme.text }]}>
            {link}
          </Text>
          <Button title="Share link" onPress={share} />
        </>
      ) : (
        <>
          <Text style={[styles.body, { color: theme.textSecondary }]}>
            This request was created earlier, so its link can&apos;t be shown again. Get a new link to share.
          </Text>
          <Button title="Get a new link" loading={ask.isPending} onPress={() => ask.mutate()} />
        </>
      )}
      {cancel.isError ? <Notice message={cancel.error.message} /> : null}
      <Button title="Cancel request" variant="secondary" loading={cancel.isPending} onPress={() => cancel.mutate()} />
    </Card>
  );
}

const styles = StyleSheet.create({
  container: { gap: Spacing.five },
  lockIcon: { fontSize: 48, textAlign: 'center' },
  names: { fontSize: 30, fontWeight: 700, textAlign: 'center' },
  counter: { fontSize: 20, fontWeight: 600, textAlign: 'center' },
  since: { fontSize: 15, textAlign: 'center' },
  actions: { gap: Spacing.two },
  cardTitle: { fontSize: 20, fontWeight: 700 },
  body: { fontSize: 17, lineHeight: 24 },
  link: { fontSize: 14, fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }) },
});
