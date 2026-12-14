import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { Screen } from '@/components/ui/screen';
import { Sticker } from '@/components/ui/sticker';
import { AppText } from '@/components/ui/text';
import { Spacing } from '@/constants/theme';
import { usePendingLink } from '@/links/pending-link';

export default function WelcomeScreen() {
  const pendingLink = usePendingLink();
  return (
    <Screen
      centered
      footer={
        <>
          <Button title="Create account" onPress={() => router.push('/sign-up')} />
          <Button title="I already have an account" variant="secondary" onPress={() => router.push('/sign-in')} />
        </>
      }
    >
      <View style={styles.hero}>
        <Sticker emoji="🔐" size={140} />
        <AppText accessibilityRole="header" variant="display" center>
          Lock
        </AppText>
        <AppText variant="body" color="textSecondary" center style={styles.tagline}>
          Lock in with your person. One partner, for real.
        </AppText>
      </View>
      {pendingLink ? (
        <Notice
          tone="info"
          message={
            pendingLink.kind === 'invite'
              ? 'Someone invited you to lock in. Sign in or create an account to answer.'
              : "Sign in to answer your partner's request."
          }
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: Spacing.three },
  tagline: { fontSize: 19, lineHeight: 27, maxWidth: 300 },
});
