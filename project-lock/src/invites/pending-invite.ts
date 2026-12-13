/**
 * An invite link opened while logged out. The invite screen keeps its token here, the user signs in
 * or signs up, and home then sends them back to the invite. Kept in memory: it only needs to survive
 * the sign-in, not an app restart.
 */
import { useSyncExternalStore } from 'react';

let pendingToken: string | null = null;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

export function setPendingInvite(token: string | null): void {
  pendingToken = token;
  emit();
}

/** Read and clear in one step, so the redirect happens only once. */
export function takePendingInvite(): string | null {
  const token = pendingToken;
  if (token !== null) setPendingInvite(null);
  return token;
}

export function usePendingInvite(): string | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => pendingToken,
    () => pendingToken,
  );
}
