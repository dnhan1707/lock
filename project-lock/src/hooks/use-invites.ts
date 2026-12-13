/**
 * Server state for invites. Each hook wraps one endpoint and keeps the cache consistent:
 * whenever an action can change who is locked, /me and the current invite are refreshed.
 */
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';

import { devApi, invitesApi } from '@/api/endpoints';
import type { InviteCreatedResponse, LockInfo, MeResponse } from '@/api/types';
import { INVITE_POLL_MS } from '@/config';

import { ME_KEY } from './use-me';

export const CURRENT_INVITE_KEY = ['invites', 'current'] as const;
/** The share link of the invite created on this device. The server cannot give it again (it keeps a hash). */
export const CREATED_INVITE_KEY = ['invites', 'created'] as const;

const inviteViewKey = (token: string) => ['invites', 'view', token] as const;

function refreshLockState(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ME_KEY }),
    queryClient.invalidateQueries({ queryKey: CURRENT_INVITE_KEY }),
  ]);
}

/** My latest invite. While it is pending, ask the server every few seconds whether it was answered. */
export function useCurrentInvite(enabled: boolean) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: CURRENT_INVITE_KEY,
    queryFn: async () => {
      const { invite } = await invitesApi.current();
      // Accepted (by them) or superseded (I got locked another way): my lock state changed.
      if (invite && (invite.status === 'accepted' || invite.status === 'superseded')) {
        const me = queryClient.getQueryData<MeResponse>(ME_KEY);
        if (me && !me.lock) void queryClient.invalidateQueries({ queryKey: ME_KEY });
      }
      return invite;
    },
    enabled,
    refetchInterval: (query) => (query.state.data?.status === 'pending' ? INVITE_POLL_MS : false),
  });
}

/** The invite created on this device (with its share link), if any. Never fetched: only set by useCreateInvite. */
export function useCreatedInvite(): InviteCreatedResponse | null {
  const { data } = useQuery<InviteCreatedResponse | null>({
    queryKey: CREATED_INVITE_KEY,
    queryFn: () => null,
    enabled: false,
    staleTime: Infinity,
  });
  return data ?? null;
}

export function useCreateInvite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: invitesApi.create,
    onSuccess: async (created) => {
      queryClient.setQueryData(CREATED_INVITE_KEY, created);
      await queryClient.invalidateQueries({ queryKey: CURRENT_INVITE_KEY });
    },
    onError: () => refreshLockState(queryClient), // e.g. ALREADY_LOCKED: show the real state
  });
}

export function useCancelInvite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: invitesApi.cancelCurrent,
    onSettled: async () => {
      queryClient.removeQueries({ queryKey: CREATED_INVITE_KEY });
      await queryClient.invalidateQueries({ queryKey: CURRENT_INVITE_KEY });
    },
  });
}

export function useInviteView(token: string) {
  return useQuery({ queryKey: inviteViewKey(token), queryFn: () => invitesApi.view(token) });
}

export function useAcceptInvite(token: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => invitesApi.accept(token),
    onSuccess: async (lock: LockInfo) => {
      // Show the Locked screen right away, then confirm with the server.
      queryClient.setQueryData<MeResponse>(ME_KEY, (me) => (me ? { ...me, lock } : me));
      await refreshLockState(queryClient);
    },
    onError: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: inviteViewKey(token) }),
        refreshLockState(queryClient), // ALREADY_LOCKED: home must show the Locked screen
      ]),
  });
}

export function useDeclineInvite(token: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => invitesApi.decline(token),
    onSettled: () => queryClient.invalidateQueries({ queryKey: inviteViewKey(token) }),
  });
}

/** Development only: end the lock so the flow can be tried again. */
export function useDevUnlock() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: devApi.unlock,
    onSettled: async () => {
      queryClient.removeQueries({ queryKey: CREATED_INVITE_KEY });
      await refreshLockState(queryClient);
    },
  });
}
