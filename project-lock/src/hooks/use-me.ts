import { useQuery } from '@tanstack/react-query';

import { meApi } from '@/api/endpoints';
import { INVITE_POLL_MS } from '@/config';

export const ME_KEY = ['me'] as const;

/**
 * The logged-in user and their lock state (GET /me). Cached and shared by every screen.
 * While locked, it is re-checked every few seconds: the partner can end the lock at any time ("Alice ended
 * your lock." should appear within seconds), and notifications (v4) may be off or not arrive.
 */
export function useMe() {
  return useQuery({
    queryKey: ME_KEY,
    queryFn: meApi.get,
    refetchInterval: (query) => (query.state.data?.lock ? INVITE_POLL_MS : false),
  });
}
