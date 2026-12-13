import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState } from 'react';
import { useColorScheme } from 'react-native';

import { isApiError } from '@/api/client';
import { AuthProvider, useAuth } from '@/auth/auth-context';

SplashScreen.preventAutoHideAsync().catch(() => {});

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // Retry network blips, but not answers like 404 or 409: asking again gives the same answer.
        retry: (failureCount, error) =>
          failureCount < 2 && !(isApiError(error) && error.status >= 400 && error.status < 500),
      },
      mutations: { retry: false },
    },
  });
}

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const [queryClient] = useState(makeQueryClient);
  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <RootNavigator />
        </AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}

/**
 * Which screens exist depends on the login state. A screen whose guard is false cannot be visited:
 * navigating to it redirects. So logging out instantly removes every app screen, and vice versa.
 */
function RootNavigator() {
  const { status } = useAuth();

  useEffect(() => {
    if (status !== 'loading') SplashScreen.hideAsync().catch(() => {});
  }, [status]);

  if (status === 'loading') return null; // the splash screen is still showing

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={status === 'signedIn'} redirectTo="/welcome">
        <Stack.Screen name="(app)" />
      </Stack.Protected>
      <Stack.Protected guard={status === 'signedOut'} redirectTo="/">
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      {/* Reachable signed in or out: it handles both (it remembers the link across sign-in). */}
      <Stack.Screen name="invite/[token]" />
      <Stack.Screen name="breakup/[token]" />
    </Stack>
  );
}
