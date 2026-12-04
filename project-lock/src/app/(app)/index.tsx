import { StyleSheet, Text } from 'react-native';

import { useAuth } from '@/auth/auth-context';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { Screen } from '@/components/ui/screen';
import { useMe } from '@/hooks/use-me';
import { useTheme } from '@/hooks/use-theme';

/** Home. This branch shows who you are; the Single and Locked home screens come with the lock flow. */
export default function HomeScreen() {
  const theme = useTheme();
  const { signOut } = useAuth();
  const me = useMe();

  return (
    <Screen centered footer={<Button title="Log out" variant="secondary" onPress={signOut} />}>
      {me.isPending ? (
        <Text style={{ color: theme.textSecondary }}>Loading…</Text>
      ) : me.isError ? (
        <>
          <Notice message={me.error.message} />
          <Button title="Try again" variant="secondary" onPress={() => me.refetch()} />
        </>
      ) : (
        <>
          <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>
            Hi, {me.data.first_name}
          </Text>
          <Text style={[styles.body, { color: theme.textSecondary }]}>
            {me.data.lock
              ? `You're locked with ${me.data.lock.partner.first_name}.`
              : "You're not locked to anyone yet."}
          </Text>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 32, fontWeight: 700 },
  body: { fontSize: 18, lineHeight: 26 },
});
