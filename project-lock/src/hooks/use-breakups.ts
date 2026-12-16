/**
 * Server state for ending a lock. Whenever a lock can have ended, /me (and the history) are refreshed.
 */
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';

import { breakupsApi, lockApi, meApi } from '@/api/endpoints';
import type { BreakupRequestCreated, MeResponse } from '@/api/types';
import { INVITE_POLL_MS } from '@/config';

import { ME_KEY } from './use-me';

export const CURRENT_BREAKUP_KEY = ['lock', 'breakup-request'] as const;
/** The share link of the request created on this device. The server cannot give it again (it keeps a hash). */
export const CREATED_BREAKUP_KEY = ['lock', 'breakup-created'] as const;
export const HISTORY_KEY = ['me', 'history'] as const;

const breakupViewKey = (token: string) => ['breakups', 'view', token] as const;

function refreshAfterLockChange(queryClient: QueryClient) {
  queryClient.removeQueries({ queryKey: CREATED_BREAKUP_KEY });
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ME_KEY }),
    queryClient.invalidateQueries({ queryKey: CURRENT_BREAKUP_KEY }),
  ]);
}

/** The latest "end together" request on my lock. While it is pending, check every few seconds. */
export function useCurrentBreakupRequest(enabled: boolean) {
  return useQuery({
    queryKey: CURRENT_BREAKUP_KEY,
    queryFn: async () => (await lockApi.currentBreakupRequest()).request,
    enabled,
    refetchInterval: (query) => (query.state.data?.status === 'pending' ? INVITE_POLL_MS : false),
  });
}

/** The request created on this device (with its share link), if any. Never fetched: set by useCreateBreakupRequest. */
export function useCreatedBreakupRequest(): BreakupRequestCreated | null {
  const { data } = useQuery<BreakupRequestCreated | null>({
    queryKey: CREATED_BREAKUP_KEY,
    queryFn: () => null,
    enabled: false,
    staleTime: Infinity,
  });
  return data ?? null;
}

export function useEndLock() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: lockApi.end,
    onSuccess: () => {
      // Show the Single screen right away; the server confirms below.
      queryClient.setQueryData<MeResponse>(ME_KEY, (me) => (me ? { ...me, lock: null } : me));
    },
    onSettled: () => refreshAfterLockChange(queryClient), // also on NOT_LOCKED: the partner was first
  });
}

export function useCreateBreakupRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: lockApi.createBreakupRequest,
    onSuccess: async (created) => {
      queryClient.setQueryData(CREATED_BREAKUP_KEY, created);
      await queryClient.invalidateQueries({ queryKey: CURRENT_BREAKUP_KEY });
    },
    onError: () => refreshAfterLockChange(queryClient),
  });
}

export function useCancelBreakupRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: lockApi.cancelBreakupRequest,
    onSettled: async () => {
      queryClient.removeQueries({ queryKey: CREATED_BREAKUP_KEY });
      await queryClient.invalidateQueries({ queryKey: CURRENT_BREAKUP_KEY });
    },
  });
}

export function useBreakupView(token: string) {
  return useQuery({ queryKey: breakupViewKey(token), queryFn: () => breakupsApi.view(token) });
}

export function useAgreeBreakup(token: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => breakupsApi.agree(token),
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: breakupViewKey(token) });
      await refreshAfterLockChange(queryClient);
    },
  });
}

export function useDeclineBreakup(token: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => breakupsApi.decline(token),
    onSettled: () => queryClient.invalidateQueries({ queryKey: breakupViewKey(token) }),
  });
}

/** "Alice ended your lock." was shown: tell the server so it is not shown again. */
export function useDismissLockEndedNotice() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: meApi.dismissLockEndedNotice,
    onSuccess: () => {
      queryClient.setQueryData<MeResponse>(ME_KEY, (me) => (me ? { ...me, lock_ended_notice: null } : me));
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ME_KEY }),
  });
}

export function useHistory() {
  return useQuery({ queryKey: HISTORY_KEY, queryFn: async () => (await meApi.history()).entries });
}
