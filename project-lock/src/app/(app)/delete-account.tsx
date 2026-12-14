/** Delete account: in 30 days (can be cancelled), or right away (versions/version2.md, step 6). */
import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { Screen } from '@/components/ui/screen';
import { Spacing } from '@/constants/theme';
import { useRemoveNow, useScheduleDeletion } from '@/hooks/use-account';
import { useMe } from '@/hooks/use-me';
import { useTheme } from '@/hooks/use-theme';

export default function DeleteAccountScreen() {
  const theme = useTheme();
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
          <Button title="Keep my account" variant="secondary" disabled={busy} onPress={() => router.back()} />
        </>
      }
    >
      <View style={styles.container}>
        <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>
          Delete your account?
        </Text>
        {partner ? (
          <Notice message={`Deleting your account ends your lock with ${partner}. ${partner} will be told.`} />
        ) : null}
        <Text style={[styles.body, { color: theme.text }]}>
          This deletes your account, your history and all your data. You can create a new account with this phone
          number later.
        </Text>
        <Text style={[styles.body, { color: theme.textSecondary }]}>
          <Text style={styles.bold}>Delete in 30 days:</Text> you can still log in and cancel until then. You
          can&apos;t lock in with anyone meanwhile.
        </Text>
        <Text style={[styles.body, { color: theme.textSecondary }]}>
          <Text style={styles.bold}>Remove now:</Text> everything is gone right away and you are logged out.
        </Text>
        {failed ? <Notice message={failed.message} /> : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { gap: Spacing.three },
  title: { fontSize: 28, fontWeight: 700 },
  body: { fontSize: 17, lineHeight: 24 },
  bold: { fontWeight: 700 },
});
