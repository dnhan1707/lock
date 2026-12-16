/**
 * Remembers on this phone that the user answered "Not now" to "Turn on notifications?", so the card
 * doesn't come back. Phones only: the card never shows on the web.
 */
import * as SecureStore from 'expo-secure-store';

const KEY = 'push-prompt-dismissed';

export async function promptDismissed(): Promise<boolean> {
  try {
    return (await SecureStore.getItemAsync(KEY)) === 'yes';
  } catch {
    return false;
  }
}

export async function dismissPrompt(): Promise<void> {
  try {
    await SecureStore.setItemAsync(KEY, 'yes');
  } catch {
    // Not saved: the card may come back next time. Harmless.
  }
}
