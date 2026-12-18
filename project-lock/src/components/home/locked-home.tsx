import { useState } from 'react';
import { Share, StyleSheet, Text, View } from 'react-native';

import type { LockInfo, MeResponse, MyBreakupRequest } from '@/api/types';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Notice } from '@/components/ui/notice';
import { RightNowCard } from '@/components/together/right-now-card';
import { TogetherTiles } from '@/components/together/together-tiles';
import { Sticker } from '@/components/ui/sticker';
import { AppText } from '@/components/ui/text';
import { Fonts, Radius, Spacing } from '@/constants/theme';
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
      <Card tone="pink">
        <View style={styles.couple}>
          <Avatar name={me.first_name} photoUrl={me.photo_url} photoLabel="Your photo" size={88} />
          <View style={[styles.heart, { backgroundColor: theme.surface }]}>
            <Text style={styles.heartEmoji} accessibilityElementsHidden importantForAccessibility="no">
              🔒
            </Text>
          </View>
          <Avatar
            name={lock.partner.first_name}
            photoUrl={lock.partner.photo_url}
            photoLabel={`${lock.partner.first_name}'s photo`}
            size={88}
          />
        </View>
        <AppText accessibilityRole="header" variant="title" center>
          {me.first_name} & {lock.partner.first_name}
        </AppText>
        <LockedFor label={lockedForLabel(lock.locked_at, now)} />
        <View style={[styles.sincePill, { backgroundColor: theme.surface }]}>
          <AppText variant="label" color="textSecondary">
            Since {formatDate(lock.locked_at)}
          </AppText>
        </View>
      </Card>

      <RightNowCard lock={lock} />
      <TogetherTiles partnerName={lock.partner.first_name} />

      <EndLock partnerName={lock.partner.first_name} request={request.data ?? null} />
    </View>
  );
}

function EndLock({ partnerName, request }: { partnerName: string; request: MyBreakupRequest | null }) {
  const end = useEndLock();
  const ask = useCreateBreakupRequest();
  const [confirming, setConfirming] = useState(false);

  if (request?.status === 'pending' && request.created_by_me) {
    return <WaitingForPartner partnerName={partnerName} request={request} />;
  }

  if (confirming) {
    return (
      <Card>
        <Sticker emoji="💔" size={88} />
        <AppText variant="heading" center>
          End your lock with {partnerName}?
        </AppText>
        <AppText color="textSecondary" center>
          {partnerName} will be told. This can&apos;t be undone.
        </AppText>
        {end.isError ? <Notice message={end.error.message} /> : null}
        <Button title="End lock" variant="danger" loading={end.isPending} onPress={() => end.mutate()} />
        <Button title="Cancel" variant="ghost" disabled={end.isPending} onPress={() => setConfirming(false)} />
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
      <Button title="End lock" variant="ghost" onPress={() => setConfirming(true)} />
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
      <Sticker emoji="🤝" size={88} tone="yellow" />
      <AppText variant="heading" center>
        Waiting for {partnerName} to agree
      </AppText>
      <AppText color="textSecondary" center>
        {timeLeftLabel(request.expires_at, now)}
      </AppText>
      {link ? (
        <>
          <View style={[styles.linkBox, { borderColor: theme.tint, backgroundColor: theme.tintSoft }]}>
            <AppText selectable testID="breakup-link" style={styles.link} center>
              {link}
            </AppText>
          </View>
          <Button title="Share link" onPress={share} />
        </>
      ) : (
        <>
          <AppText color="textSecondary" center>
            This request was created earlier, so its link can&apos;t be shown again. Get a new link to share.
          </AppText>
          <Button title="Get a new link" loading={ask.isPending} onPress={() => ask.mutate()} />
        </>
      )}
      {cancel.isError ? <Notice message={cancel.error.message} /> : null}
      <Button title="Cancel request" variant="ghost" loading={cancel.isPending} onPress={() => cancel.mutate()} />
    </Card>
  );
}

/** "locked for" in small handwriting, then "47 days" big. Read out as one: "Locked for 47 days". */
export function LockedFor({ label }: { label: string }) {
  const prefix = 'Locked for ';
  if (!label.startsWith(prefix)) {
    return (
      <AppText variant="display" color="tint" center>
        {label}
      </AppText>
    );
  }
  return (
    <View accessible accessibilityLabel={label} style={styles.lockedFor}>
      <AppText variant="hand" color="textSecondary" center>
        locked for
      </AppText>
      <AppText variant="display" color="tint" center>
        {label.slice(prefix.length)}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  lockedFor: { alignItems: 'center' },
  container: { gap: Spacing.five },
  couple: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  heart: {
    width: 44,
    height: 44,
    borderRadius: 22,
    marginHorizontal: -10,
    zIndex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heartEmoji: { fontSize: 22 },
  sincePill: {
    alignSelf: 'center',
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one,
  },
  actions: { gap: Spacing.two },
  linkBox: { borderWidth: 2, borderStyle: 'dashed', borderRadius: Radius.medium, padding: Spacing.three },
  link: { fontFamily: Fonts.bold, fontSize: 14 },
});
