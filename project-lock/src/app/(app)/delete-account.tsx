/** Delete account: in 30 days (can be cancelled), or right away (versions/version2.md, step 6). */
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { Screen } from '@/components/ui/screen';
import { Sticker } from '@/components/ui/sticker';
import { AppText, Title } from '@/components/ui/text';
import { Spacing } from '@/constants/theme';
import { useRemoveNow, useScheduleDeletion } from '@/hooks/use-account';
import { useMe } from '@/hooks/use-me';

export default function DeleteAccountScreen() {
  const me = useMe();
  const schedule = useScheduleDeletion();
  const removeNow = useRemoveNow();
  const busy = schedule.isPending || removeNow.isPending;
  const partner = me.data?.lock?.partner.first_name;
  const failed = schedule.error ?? removeNow.error;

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
          <Button
            title="Remove now"
            variant="danger"
            loading={removeNow.isPending}
            disabled={busy}
            onPress={() => removeNow.mutate()}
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
          This deletes your account, your history and all your data. You can create a new account with this phone
          number later.
        </AppText>
        <AppText color="textSecondary">
          <AppText variant="bodyStrong">Delete in 30 days:</AppText> you can still log in and cancel until then. You
          can&apos;t lock in with anyone meanwhile.
        </AppText>
        <AppText color="textSecondary">
          <AppText variant="bodyStrong">Remove now:</AppText> everything is gone right away and you are logged out.
        </AppText>
        {failed ? <Notice message={failed.message} /> : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { gap: Spacing.three },
});
