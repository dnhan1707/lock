/** In-memory stand-in for src/auth/token-storage.ts (the real one needs the phone's keychain). */
export type StoredTokens = { accessToken: string; refreshToken: string };

let stored: StoredTokens | null = null;

export async function loadTokens(): Promise<StoredTokens | null> {
  return stored;
}

export async function saveTokens(tokens: StoredTokens): Promise<void> {
  stored = { ...tokens };
}

export async function clearTokens(): Promise<void> {
  stored = null;
}

/** Test helpers. */
export function peekStoredTokens(): StoredTokens | null {
  return stored;
}

export function seedStoredTokens(tokens: StoredTokens | null): void {
  stored = tokens;
}
