/** One wish (versions/version5.md, part 2), as its owner or their partner sees it. */
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Linking, StyleSheet, Text, View } from 'react-native';

import type { PartnerWishInfo, WishInfo } from '@/api/types';
import { Button } from '@/components/ui/button';
import { AppText } from '@/components/ui/text';
import { Radius, Spacing } from '@/constants/theme';
import { useClaimWish, useUpdateWish } from '@/hooks/use-together';
import { useTheme } from '@/hooks/use-theme';
import { photoSource } from '@/photos/source';

type Props = { wish: WishInfo; mine: true } | { wish: PartnerWishInfo; mine: false };

export function WishCard(props: Props) {
  const { wish } = props;
  const theme = useTheme();
  const received = wish.received_at !== null;
  const claimed = !props.mine && props.wish.claimed_by_me;

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: claimed ? theme.tintSoft : theme.surface, shadowColor: theme.shadow, opacity: received ? 0.7 : 1 },
      ]}
    >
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
          <AppText variant="bodyStrong">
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
      <AppText variant="bodyStrong" color="tint" style={styles.flex}>
        💝 You&apos;re getting this
      </AppText>
      <Button title="Undo" variant="ghost" loading={claim.isPending} onPress={() => claim.mutate({ id: wish.id, claim: false })} />
    </View>
  ) : (
    <Button title="I'll get this 🎁" loading={claim.isPending} onPress={() => claim.mutate({ id: wish.id, claim: true })} />
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radius.large,
    padding: Spacing.three,
    gap: Spacing.two,
    shadowOpacity: 0.07,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  top: { flexDirection: 'row', gap: Spacing.three },
  photo: { width: 84, height: 84, borderRadius: Radius.medium },
  placeholder: { alignItems: 'center', justifyContent: 'center' },
  placeholderEmoji: { fontSize: 36 },
  text: { flex: 1, gap: Spacing.one },
  price: { alignSelf: 'flex-start', borderRadius: Radius.pill, paddingHorizontal: Spacing.two, paddingVertical: Spacing.half },
  actions: { flexDirection: 'row', gap: Spacing.two },
  flex: { flex: 1 },
  claimed: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
});
