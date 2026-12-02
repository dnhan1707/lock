import { Platform, Share, StyleSheet, Text, View } from 'react-native';

import type { MeResponse, MyInvite } from '@/api/types';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Notice } from '@/components/ui/notice';
import { Spacing } from '@/constants/theme';
import { useCancelInvite, useCreatedInvite, useCreateInvite, useCurrentInvite } from '@/hooks/use-invites';
import { useTheme } from '@/hooks/use-theme';
import { invitePath } from '@/invites/invite-link';
import { timeLeftLabel, useNow } from '@/lib/time';

/** Home while single: start an invite, wait for an answer, or see what happened to the last one. */
export function SingleHome({ me }: { me: MeResponse }) {
  const theme = useTheme();
  const current = useCurrentInvite(true);
  const create = useCreateInvite();
  const invite = current.data ?? null;

  return (
    <View style={styles.container}>
      <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>
        Hi, {me.first_name}
      </Text>

      {invite?.status === 'pending' ? (
        <Waiting invite={invite} />
      ) : (
        <>
          <LastInviteOutcome invite={invite} />
          <Text style={[styles.body, { color: theme.textSecondary }]}>
            You&apos;re not locked to anyone yet.
          </Text>
          {create.isError ? <Notice message={create.error.message} /> : null}
          <Button title="Lock in with someone" loading={create.isPending} onPress={() => create.mutate()} />
        </>
      )}
    </View>
  );
}

function LastInviteOutcome({ invite }: { invite: MyInvite | null }) {
  if (invite?.status === 'declined') {
    const name = invite.responder?.first_name ?? 'They';
    return <Notice tone="info" message={`${name} declined your invite. You can send a new one.`} />;
  }
  if (invite?.status === 'expired') {
    return <Notice tone="info" message="Your invite expired. You can send a new one." />;
  }
  return null;
}

function Waiting({ invite }: { invite: MyInvite }) {
  const theme = useTheme();
  const now = useNow(30_000);
  const created = useCreatedInvite();
  const create = useCreateInvite();
  const cancel = useCancelInvite();
  // The share link exists only on the device that created this invite (the server keeps a hash).
  const link = created?.id === invite.id ? created.link : null;

  async function share() {
    if (!link) return;
    try {
      await Share.share({ message: `Lock in with me on Lock: ${link}` });
    } catch {
      // Sharing is unavailable (some browsers): the link is shown on screen to copy instead.
    }
  }

  return (
    <Card>
      <Text style={[styles.cardTitle, { color: theme.text }]}>Waiting for someone to accept</Text>
      <Text style={[styles.body, { color: theme.textSecondary }]}>{timeLeftLabel(invite.expires_at, now)}</Text>

      {link ? (
        <>
          <Text selectable testID="invite-link" style={[styles.link, { color: theme.text }]}>
            {link}
          </Text>
          {__DEV__ && Platform.OS === 'web' && created ? (
            <Text selectable style={[styles.devHint, { color: theme.textSecondary }]}>
              Dev: open {invitePath(created.token)} in another browser to answer it.
            </Text>
          ) : null}
          <Button title="Share link" onPress={share} />
        </>
      ) : (
        <>
          <Text style={[styles.body, { color: theme.textSecondary }]}>
            This invite was created earlier, so its link can&apos;t be shown again. Get a new link to share.
          </Text>
          <Button title="Get a new link" loading={create.isPending} onPress={() => create.mutate()} />
        </>
      )}

      {cancel.isError ? <Notice message={cancel.error.message} /> : null}
      <Button title="Cancel invite" variant="secondary" loading={cancel.isPending} onPress={() => cancel.mutate()} />
    </Card>
  );
}

const styles = StyleSheet.create({
  container: { gap: Spacing.four },
  title: { fontSize: 32, fontWeight: 700 },
  body: { fontSize: 17, lineHeight: 24 },
  cardTitle: { fontSize: 20, fontWeight: 700 },
  link: { fontSize: 14, fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }) },
  devHint: { fontSize: 13 },
});
