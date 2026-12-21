import {
  Nunito_600SemiBold,
  Nunito_700Bold,
  Nunito_800ExtraBold,
  Nunito_900Black,
  useFonts,
} from '@expo-google-fonts/nunito';
import { Caveat_500Medium, Caveat_700Bold } from '@expo-google-fonts/caveat';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider, type Theme } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState } from 'react';
import { useColorScheme } from 'react-native';

import { isApiError } from '@/api/client';
import { AuthProvider, useAuth } from '@/auth/auth-context';
import { Colors, Fonts } from '@/constants/theme';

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

/** Navigation (headers, screen backgrounds during transitions) in the app's own colors and font. */
function navigationTheme(scheme: 'light' | 'dark'): Theme {
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const c = Colors[scheme];
  return {
    ...base,
    colors: { ...base.colors, primary: c.tint, background: c.background, card: c.background, text: c.text, border: c.rule },
    fonts: {
      regular: { fontFamily: Fonts.regular, fontWeight: '600' },
      medium: { fontFamily: Fonts.bold, fontWeight: '700' },
      bold: { fontFamily: Fonts.heavy, fontWeight: '800' },
      heavy: { fontFamily: Fonts.black, fontWeight: '900' },
    },
  };
}

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const [queryClient] = useState(makeQueryClient);
  const [fontsLoaded, fontError] = useFonts({
    Nunito_600SemiBold,
    Nunito_700Bold,
    Nunito_800ExtraBold,
    Nunito_900Black,
    Caveat_500Medium,
    Caveat_700Bold,
  });
  // Keep the splash screen until the font is ready (or failed: then the system font is used).
  if (!fontsLoaded && !fontError) return null;
  return (
    <ThemeProvider value={navigationTheme(colorScheme === 'dark' ? 'dark' : 'light')}>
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
