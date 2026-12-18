/** Wishlists (versions/version5.md, part 2): your partner's, and yours. */
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { WishCard } from '@/components/together/wish-card';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { Screen } from '@/components/ui/screen';
import { Sticker } from '@/components/ui/sticker';
import { AppText, Title } from '@/components/ui/text';
import { Spacing } from '@/constants/theme';
import { useMe } from '@/hooks/use-me';
import { useMyWishes, usePartnerWishes } from '@/hooks/use-together';
import { useTheme } from '@/hooks/use-theme';

export default function WishlistScreen() {
  const me = useMe();
  const partner = me.data?.lock?.partner.first_name ?? 'Partner';
  const [tab, setTab] = useState<'partner' | 'mine'>('partner');

  return (
    <Screen>
      <View style={styles.container}>
        <Title>Wishlists</Title>
        <Tabs tab={tab} onChange={setTab} partner={partner} />
        {tab === 'partner' ? <PartnerList partner={partner} /> : <MyList partner={partner} />}
      </View>
    </Screen>
  );
}

function Tabs({ tab, onChange, partner }: { tab: 'partner' | 'mine'; onChange: (tab: 'partner' | 'mine') => void; partner: string }) {
  const theme = useTheme();
  const tabs = [
    { key: 'partner' as const, label: `${partner}'s` },
    { key: 'mine' as const, label: 'Mine' },
  ];
  return (
    <View accessibilityRole="tablist" style={styles.tabs}>
      {tabs.map(({ key, label }) => (
        <Pressable
          key={key}
          accessibilityRole="tab"
          accessibilityState={{ selected: tab === key }}
          onPress={() => onChange(key)}
          style={styles.tab}
        >
          {/* The open tab is marked with a stroke of pink highlighter. */}
          {tab === key ? <View testID="tab-highlight" style={[styles.highlight, { backgroundColor: theme.tintSoft }]} /> : null}
          <AppText variant="heading" color={tab === key ? 'text' : 'textSecondary'}>
            {label}
          </AppText>
        </Pressable>
      ))}
    </View>
  );
}

function PartnerList({ partner }: { partner: string }) {
  const wishes = usePartnerWishes();
  if (wishes.isPending) return <AppText color="textSecondary">Loading…</AppText>;
  if (wishes.isError) return <Notice message={wishes.error.message} />;
  if (wishes.data.length === 0) {
    return (
      <Empty emoji="🎀" text={`${partner} hasn't added any wishes yet. Maybe drop a hint? 😉`} />
    );
  }
  return (
    <>
      <AppText variant="small" color="textSecondary">
        🤫 Tap &quot;I&apos;ll get this&quot; to remember what you&apos;re buying. {partner} will never see it.
      </AppText>
      {wishes.data.map((wish) => (
        <WishCard key={wish.id} wish={wish} mine={false} />
      ))}
    </>
  );
}

function MyList({ partner }: { partner: string }) {
  const wishes = useMyWishes();
  return (
    <>
      <Button title="Add a wish ✨" onPress={() => router.push('/wish-edit')} />
      {wishes.isPending ? (
        <AppText color="textSecondary">Loading…</AppText>
      ) : wishes.isError ? (
        <Notice message={wishes.error.message} />
      ) : wishes.data.length === 0 ? (
        <Empty emoji="🎁" text={`Add things you'd love. ${partner} can see your list.`} />
      ) : (
        wishes.data.map((wish) => <WishCard key={wish.id} wish={wish} mine />)
      )}
    </>
  );
}

function Empty({ emoji, text }: { emoji: string; text: string }) {
  return (
    <View style={styles.empty}>
      <Sticker emoji={emoji} size={96} tone="pink" />
      <AppText color="textSecondary" center>
        {text}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: Spacing.three },
  tabs: { flexDirection: 'row', gap: Spacing.four, paddingHorizontal: Spacing.one },
  tab: { paddingVertical: Spacing.one, paddingHorizontal: Spacing.half, minHeight: 44, justifyContent: 'center' },
  highlight: { position: 'absolute', left: -4, right: -4, bottom: 8, height: 14, borderRadius: 3, transform: [{ rotate: '-1deg' }] },
  empty: { alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.four },
});
