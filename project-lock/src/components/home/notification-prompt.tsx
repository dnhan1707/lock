import { View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { AppText } from '@/components/ui/text';
import { Spacing } from '@/constants/theme';
import { usePushPrompt } from '@/notifications/use-push';

/** "Turn on notifications?" Asks nicely before the phone's own popup, and only once. */
export function NotificationPrompt() {
  const { show, turnOn, notNow } = usePushPrompt();
  if (!show) return null;
  return (
    <Card tone="yellow">
      <AppText variant="heading">🔔 Turn on notifications?</AppText>
      <AppText color="textSecondary">
        We&apos;ll tell you when someone accepts your invite or something changes with your lock.
      </AppText>
      <View style={{ gap: Spacing.two }}>
        <Button title="Turn on" onPress={turnOn} />
        <Button title="Not now" variant="ghost" onPress={notNow} />
      </View>
    </Card>
  );
}
