import Constants from 'expo-constants';
import { Platform } from 'react-native';

const API_PORT = 8000;

/**
 * Where the backend runs, first match wins:
 * 1. EXPO_PUBLIC_API_URL from .env (see .env.example). Use it for a deployed backend or tunnel mode.
 * 2. In development on a phone or emulator: the computer the app was loaded from (Expo's dev server
 *    address, e.g. 192.168.1.20:8081), on the API port. So a real phone works with no setup.
 * 3. localhost (web, iOS simulator), or 10.0.2.2 on Android, the emulator's name for the computer.
 */
export function resolveApiUrl(options: {
  envUrl: string | undefined;
  devServerHostUri: string | undefined;
  platform: typeof Platform.OS;
}): string {
  const { envUrl, devServerHostUri, platform } = options;
  if (envUrl) return envUrl.replace(/\/+$/, '');

  const devHost = devServerHostUri?.split('/')[0].replace(/:\d+$/, '');
  if (devHost && platform !== 'web') return `http://${devHost}:${API_PORT}`;

  return platform === 'android' ? `http://10.0.2.2:${API_PORT}` : `http://localhost:${API_PORT}`;
}

export const API_URL = resolveApiUrl({
  envUrl: process.env.EXPO_PUBLIC_API_URL,
  devServerHostUri: Constants.expoConfig?.hostUri,
  platform: Platform.OS,
});

/** How often the app asks the server whether something changed: an invite answered, a lock ended (no push yet). */
export const INVITE_POLL_MS = 3000;
