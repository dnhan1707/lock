/**
 * Deleting your account (versions/version2.md, "Deleting your account"). Since Version 4 it always takes 30 days:
 * there is no "Remove now".
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { meApi } from '@/api/endpoints';
import type { MeResponse } from '@/api/types';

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
