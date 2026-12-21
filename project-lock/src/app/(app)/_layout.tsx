import { Stack } from 'expo-router';

import { Fonts } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useNotificationListeners } from '@/notifications/use-push';

export default function AppLayout() {
  const theme = useTheme();
  useNotificationListeners();
  return (
    <Stack
      screenOptions={{
        headerShadowVisible: false,
        headerBackButtonDisplayMode: 'minimal',
        headerTintColor: theme.tint,
        headerStyle: { backgroundColor: theme.background },
        headerTitleStyle: { fontFamily: Fonts.heavy, color: theme.text },
      }}
    >
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="profile" options={{ title: 'Profile' }} />
      <Stack.Screen name="delete-account" options={{ title: 'Delete account' }} />
      <Stack.Screen name="lookup" options={{ title: '' }} />
      <Stack.Screen name="report-photo" options={{ title: 'Report photo' }} />
      <Stack.Screen name="mood" options={{ title: 'Right now' }} />
      <Stack.Screen name="wishlist" options={{ title: '' }} />
      <Stack.Screen name="wish-edit" options={{ title: '' }} />
      <Stack.Screen name="our-list" options={{ title: '' }} />
    </Stack>
  );
}
