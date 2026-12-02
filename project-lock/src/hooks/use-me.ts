import { useQuery } from '@tanstack/react-query';

import { meApi } from '@/api/endpoints';

export const ME_KEY = ['me'] as const;

/** The logged-in user and their lock state (GET /me). Cached and shared by every screen. */
export function useMe() {
  return useQuery({ queryKey: ME_KEY, queryFn: meApi.get });
}
