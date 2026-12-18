/** One wish (versions/version5.md, part 2), as its owner or their partner sees it: a polaroid taped to the page. */
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Linking, StyleSheet, Text, View } from 'react-native';

import type { PartnerWishInfo, WishInfo } from '@/api/types';
import { Button } from '@/components/ui/button';
import { AppText } from '@/components/ui/text';
import { Tape } from '@/components/ui/tape';
import { PaperShadow, Radius, Spacing } from '@/constants/theme';
import { useClaimWish, useUpdateWish } from '@/hooks/use-together';
import { useTheme } from '@/hooks/use-theme';
import { photoSource } from '@/photos/source';

type Props = { wish: WishInfo; mine: true } | { wish: PartnerWishInfo; mine: false };

export function WishCard(props: Props) {
  const { wish } = props;
  const theme = useTheme();
  const received = wish.received_at !== null;
  const claimed = !props.mine && props.wish.claimed_by_me;
  const tilt = tiltFor(wish.id);

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: claimed ? theme.tintSoft : theme.surface,
          shadowColor: theme.shadow,
          opacity: received ? 0.7 : 1,
          transform: [{ rotate: `${tilt}deg` }],
        },
      ]}
    >
      <Tape color={wish.id.charCodeAt(0)} tilt={-tilt * 2} />
      <View style={styles.top}>
        {wish.photo_url ? (
          <Image
            accessible
            accessibilityLabel={`Photo of ${wish.title}`}
            source={{ uri: photoSource(wish.photo_url) }}
            contentFit="cover"
            style={styles.photo}
          />
        ) : (
          <View style={[styles.photo, styles.placeholder, { backgroundColor: theme.accentSoft }]}>
            <Text style={styles.placeholderEmoji}>🎁</Text>
          </View>
        )}
        <View style={styles.text}>
          <AppText variant="heading">
            {wish.starred ? '⭐ ' : ''}
            {wish.title}
          </AppText>
          {wish.price ? (
            <View style={[styles.price, { backgroundColor: theme.backgroundElement }]}>
              <AppText variant="label">{wish.price}</AppText>
            </View>
          ) : null}
          {wish.note ? (
            <AppText variant="small" color="textSecondary">
              {wish.note}
            </AppText>
          ) : null}
          {received ? (
            <AppText variant="small" color="success">
              Got it 🎉
            </AppText>
          ) : null}
        </View>
      </View>
      {wish.link ? <Button title="Open link ↗" variant="ghost" onPress={() => void Linking.openURL(wish.link!)} /> : null}
      {props.mine ? <MineActions wish={props.wish} /> : received ? null : <ClaimButton wish={props.wish} />}
    </View>
  );
}

function MineActions({ wish }: { wish: WishInfo }) {
  const update = useUpdateWish();
  const received = wish.received_at !== null;
  return (
    <View style={styles.actions}>
      <View style={styles.flex}>
        <Button title="Edit" variant="secondary" onPress={() => router.push({ pathname: '/wish-edit', params: { id: wish.id } })} />
      </View>
      <View style={styles.flex}>
        <Button
          title={received ? 'Not yet' : 'Got it 🎉'}
          variant="secondary"
          loading={update.isPending}
          onPress={() => update.mutate({ id: wish.id, body: { received: !received } })}
        />
      </View>
    </View>
  );
}

function ClaimButton({ wish }: { wish: PartnerWishInfo }) {
  const claim = useClaimWish();
  return wish.claimed_by_me ? (
    <View style={styles.claimed}>
      <AppText variant="hand" color="tint" style={styles.flex}>
        💝 You&apos;re getting this
      </AppText>
      <Button title="Undo" variant="ghost" loading={claim.isPending} onPress={() => claim.mutate({ id: wish.id, claim: false })} />
    </View>
  ) : (
    <Button title="I'll get this 🎁" loading={claim.isPending} onPress={() => claim.mutate({ id: wish.id, claim: true })} />
  );
}

/** Each polaroid is stuck on a little crooked, always the same way for the same wish. */
const TILTS = [-1.6, 1.2, -0.8, 1.8, -1.2, 0.8] as const;

function tiltFor(id: string): number {
  const n = id.charCodeAt(0) + id.charCodeAt(id.length - 1);
  return TILTS[n % TILTS.length];
}

const styles = StyleSheet.create({
  card: { borderRadius: 3, padding: Spacing.three, paddingTop: Spacing.four, gap: Spacing.two, ...PaperShadow },
  top: { flexDirection: 'row', gap: Spacing.three },
  photo: { width: 96, height: 96, borderRadius: 2 },
  placeholder: { alignItems: 'center', justifyContent: 'center' },
  placeholderEmoji: { fontSize: 36 },
  text: { flex: 1, gap: Spacing.one },
  price: { alignSelf: 'flex-start', borderRadius: Radius.pill, paddingHorizontal: Spacing.two, paddingVertical: Spacing.half },
  actions: { flexDirection: 'row', gap: Spacing.two },
  flex: { flex: 1 },
  claimed: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
});
