/** Deleting your account (versions/version2.md, "Deleting your account"). */
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { meApi } from '@/api/endpoints';
import type { MeResponse } from '@/api/types';
import { useAuth } from '@/auth/auth-context';

import { ME_KEY } from './use-me';

/** Delete in 30 days. Ends the lock now, so everything about the lock is refreshed. */
export function useScheduleDeletion() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: meApi.scheduleDeletion,
    onSuccess: (deletion) => {
      queryClient.setQueryData<MeResponse>(ME_KEY, (me) => (me ? { ...me, deletion, lock: null } : me));
    },
    onSettled: () => queryClient.invalidateQueries(),
  });
}

export function useCancelDeletion() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: meApi.cancelDeletion,
    onSuccess: () => {
      queryClient.setQueryData<MeResponse>(ME_KEY, (me) => (me ? { ...me, deletion: null } : me));
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ME_KEY }),
  });
}

/** "Remove now": the account is gone, so this device is signed out too. */
export function useRemoveNow() {
  const { signOut } = useAuth();
  return useMutation({
    mutationFn: meApi.removeNow,
    onSuccess: () => signOut(),
  });
}
