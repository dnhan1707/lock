/**
 * A link opened while logged out. Its screen keeps it here, the user signs in or signs up, and home then
 * sends them back to it. Kept in memory: it only needs to survive the sign-in, not an app restart.
 */
import { useSyncExternalStore } from 'react';

import type { AppLink } from './link';

let pending: AppLink | null = null;
const listeners = new Set<() => void>();

export function setPendingLink(link: AppLink | null): void {
  pending = link;
  listeners.forEach((listener) => listener());
}

/** Read and clear in one step, so the redirect happens only once. */
export function takePendingLink(): AppLink | null {
  const link = pending;
  if (link !== null) setPendingLink(null);
  return link;
}

export function usePendingLink(): AppLink | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => pending,
    () => pending,
  );
}
