/**
 * Web version of token-storage.ts. expo-secure-store has no web support, so the browser's localStorage
 * is used. That is fine for development in a browser; the real app runs on iOS and Android.
 */
export type StoredTokens = { accessToken: string; refreshToken: string };

const KEY = 'lock.tokens';

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null; // blocked storage (private mode, server rendering)
  }
}

export async function loadTokens(): Promise<StoredTokens | null> {
  try {
    const raw = storage()?.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<StoredTokens>) : null;
    return parsed?.accessToken && parsed.refreshToken
      ? { accessToken: parsed.accessToken, refreshToken: parsed.refreshToken }
      : null;
  } catch {
    return null;
  }
}

export async function saveTokens(tokens: StoredTokens): Promise<void> {
  storage()?.setItem(KEY, JSON.stringify(tokens));
}

export async function clearTokens(): Promise<void> {
  storage()?.removeItem(KEY);
}
