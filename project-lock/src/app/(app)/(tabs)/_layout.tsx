/** The three tabs along the bottom: Home, Look up, Profile (versions/version5.md, "Tabs"). */
import { Tabs } from 'expo-router/js-tabs';

import { PaperTabBar } from '@/components/ui/paper-tab-bar';

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <PaperTabBar {...props} />}>
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="lookup" options={{ title: 'Look up' }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
    </Tabs>
  );
}
