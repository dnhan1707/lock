/** Delete account: always in 30 days, and it can be cancelled (versions/version2.md step 6, versions/version4.md part 2). */
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { Screen } from '@/components/ui/screen';
import { Sticker } from '@/components/ui/sticker';
import { AppText, Title } from '@/components/ui/text';
import { Spacing } from '@/constants/theme';
import { useScheduleDeletion } from '@/hooks/use-account';
import { useMe } from '@/hooks/use-me';

export default function DeleteAccountScreen() {
  const me = useMe();
  const schedule = useScheduleDeletion();
  const busy = schedule.isPending;
  const partner = me.data?.lock?.partner.first_name;

  return (
    <Screen
      footer={
        <>
          <Button
            title="Delete in 30 days"
            variant="danger"
            loading={schedule.isPending}
            disabled={busy}
            onPress={() => schedule.mutate(undefined, { onSuccess: () => router.back() })}
          />
          <Button title="Keep my account" variant="ghost" disabled={busy} onPress={() => router.back()} />
        </>
      }
    >
      <View style={styles.container}>
        <Sticker emoji="🥺" size={110} tone="yellow" />
        <Title center>Delete your account?</Title>
        {partner ? (
          <Notice message={`Deleting your account ends your lock with ${partner}. ${partner} will be told.`} />
        ) : null}
        <AppText center>
          In 30 days this deletes your account, your history and all your data. You can create a new account with
          this phone number after that.
        </AppText>
        <AppText color="textSecondary">
          Until then you can still log in and cancel. You can&apos;t lock in with anyone meanwhile, and people who look
          you up see &quot;Leaving Lock&quot;.
        </AppText>
        {schedule.error ? <Notice message={schedule.error.message} /> : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { gap: Spacing.three },
});
