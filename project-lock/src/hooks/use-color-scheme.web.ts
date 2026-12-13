import { useSyncExternalStore } from 'react';
import { useColorScheme as useRNColorScheme } from 'react-native';

const noopSubscribe = () => () => {};

/**
 * Web pages are pre-rendered without knowing the user's color scheme, so the first render uses light
 * and the real scheme applies once the page runs in the browser ("hydrated").
 * useSyncExternalStore gives `false` during pre-rendering and `true` in the browser.
 */
export function useColorScheme() {
  const hydrated = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
  const colorScheme = useRNColorScheme();
  return hydrated ? colorScheme : 'light';
}
