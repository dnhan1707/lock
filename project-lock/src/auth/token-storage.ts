/**
 * Where the login tokens live between app launches. iOS and Android: the encrypted keychain/keystore
 * via expo-secure-store. Web uses token-storage.web.ts instead (Expo picks the file by platform).
 */
import * as SecureStore from 'expo-secure-store';

export type StoredTokens = { accessToken: string; refreshToken: string };

const ACCESS_KEY = 'lock.access_token';
const REFRESH_KEY = 'lock.refresh_token';

export async function loadTokens(): Promise<StoredTokens | null> {
  const [accessToken, refreshToken] = await Promise.all([
    SecureStore.getItemAsync(ACCESS_KEY),
    SecureStore.getItemAsync(REFRESH_KEY),
  ]);
  return accessToken && refreshToken ? { accessToken, refreshToken } : null;
}

export async function saveTokens(tokens: StoredTokens): Promise<void> {
  await Promise.all([
    SecureStore.setItemAsync(ACCESS_KEY, tokens.accessToken),
    SecureStore.setItemAsync(REFRESH_KEY, tokens.refreshToken),
  ]);
}

export async function clearTokens(): Promise<void> {
  await Promise.all([SecureStore.deleteItemAsync(ACCESS_KEY), SecureStore.deleteItemAsync(REFRESH_KEY)]);
}
