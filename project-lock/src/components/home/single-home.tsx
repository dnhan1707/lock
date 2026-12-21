import { router } from 'expo-router';
import { Share, StyleSheet, View } from 'react-native';

import type { MeResponse, MyInvite } from '@/api/types';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Notice } from '@/components/ui/notice';
import { Sticker } from '@/components/ui/sticker';
import { AppText } from '@/components/ui/text';
import { Fonts, Radius, Spacing } from '@/constants/theme';
import { useCancelInvite, useCreatedInvite, useCreateInvite, useCurrentInvite } from '@/hooks/use-invites';
import { useTheme } from '@/hooks/use-theme';
import { timeLeftLabel, useNow } from '@/lib/time';

/** Home while single: start an invite, wait for an answer, or see what happened to the last one. */
export function SingleHome({ me }: { me: MeResponse }) {
  const current = useCurrentInvite(true);
  const create = useCreateInvite();
  const invite = current.data ?? null;

  return (
    <View style={styles.container}>
      <View style={styles.greeting}>
        <Avatar name={me.first_name} photoUrl={me.photo_url} photoLabel="Your photo" size={56} />
        <AppText accessibilityRole="header" variant="title">
          Hi, {me.first_name}
        </AppText>
      </View>

      {invite?.status === 'pending' ? (
        <Waiting invite={invite} />
      ) : (
        <>
          <LastInviteOutcome invite={invite} />
          <Card tone="pink">
            <Sticker emoji="💌" size={110} tone="yellow" />
            <AppText variant="heading" center>
              You&apos;re not locked to anyone yet.
            </AppText>
            <AppText color="textSecondary" center>
              Send an invite to your person. When they accept, you&apos;re locked in.
            </AppText>
            {create.isError ? <Notice message={create.error.message} /> : null}
            <Button title="Lock in with someone" loading={create.isPending} onPress={() => create.mutate()} />
          </Card>
        </>
      )}

      {/* Smaller than the invite on purpose: the invite is what you came for. Look up is also a tab. */}
      <Card>
        <AppText variant="heading">Check someone&apos;s status</AppText>
        <AppText color="textSecondary">
          Type a phone number to see if they&apos;re single or locked, and how long their past locks lasted.
        </AppText>
        <Button title="Look someone up" variant="secondary" onPress={() => router.navigate('/lookup')} />
      </Card>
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
      <Sticker emoji="⏳" size={88} tone="yellow" />
      <AppText variant="heading" center>
        Waiting for someone to accept
      </AppText>
      <AppText color="textSecondary" center>
        {timeLeftLabel(invite.expires_at, now)}
      </AppText>
      <AppText variant="small" color="textSecondary" center>
        📸 While you&apos;re locked, your photo shows on each other&apos;s profile.
      </AppText>

      {link ? (
        <>
          <View style={[styles.linkBox, { borderColor: theme.tint, backgroundColor: theme.tintSoft }]}>
            <AppText selectable testID="invite-link" style={styles.link} center>
              {link}
            </AppText>
          </View>
          <Button title="Share link" onPress={share} />
        </>
      ) : (
        <>
          <AppText color="textSecondary" center>
            This invite was created earlier, so its link can&apos;t be shown again. Get a new link to share.
          </AppText>
          <Button title="Get a new link" loading={create.isPending} onPress={() => create.mutate()} />
        </>
      )}

      {cancel.isError ? <Notice message={cancel.error.message} /> : null}
      <Button title="Cancel invite" variant="ghost" loading={cancel.isPending} onPress={() => cancel.mutate()} />
    </Card>
  );
}

const styles = StyleSheet.create({
  container: { gap: Spacing.four },
  greeting: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  linkBox: { borderWidth: 2, borderStyle: 'dashed', borderRadius: Radius.medium, padding: Spacing.three },
  link: { fontFamily: Fonts.bold, fontSize: 14 },
});
