/** Version 5 "Together" (versions/version5.md): Right now, Our list, wishlists. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { togetherApi } from '@/api/endpoints';
import type { MeResponse, Mood, PlanKind, PlanUpdate, WishCreate, WishUpdate } from '@/api/types';
import { pickPhoto } from '@/photos/pick';

import { ME_KEY } from './use-me';

export const PLANS_KEY = ['plans'] as const;
export const MY_WISHES_KEY = ['wishes', 'mine'] as const;
export const PARTNER_WISHES_KEY = ['wishes', 'partner'] as const;

// --- Right now -----------------------------------------------------------------------------------

export function useSetMood() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ mood, note }: { mood: Mood; note: string | null }) => togetherApi.setMood(mood, note),
    onSuccess: (mine) => {
      queryClient.setQueryData<MeResponse>(ME_KEY, (me) =>
        me?.lock ? { ...me, lock: { ...me.lock, my_mood: mine } } : me,
      );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ME_KEY }),
  });
}

export function useClearMood() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: togetherApi.clearMood,
    onSuccess: () => {
      queryClient.setQueryData<MeResponse>(ME_KEY, (me) =>
        me?.lock ? { ...me, lock: { ...me.lock, my_mood: null } } : me,
      );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ME_KEY }),
  });
}

// --- Our list ------------------------------------------------------------------------------------

export function usePlans() {
  return useQuery({ queryKey: PLANS_KEY, queryFn: async () => (await togetherApi.plans()).plans });
}

function usePlanMutation<T>(fn: (args: T) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: fn, onSettled: () => queryClient.invalidateQueries({ queryKey: PLANS_KEY }) });
}

export function useAddPlan() {
  return usePlanMutation(({ title, kind }: { title: string; kind: PlanKind }) => togetherApi.addPlan(title, kind));
}

export function useUpdatePlan() {
  return usePlanMutation(({ id, body }: { id: string; body: PlanUpdate }) => togetherApi.updatePlan(id, body));
}

export function useDeletePlan() {
  return usePlanMutation((id: string) => togetherApi.deletePlan(id));
}

// --- Wishlists -----------------------------------------------------------------------------------

export function useMyWishes() {
  return useQuery({ queryKey: MY_WISHES_KEY, queryFn: async () => (await togetherApi.myWishes()).wishes });
}

export function usePartnerWishes() {
  return useQuery({ queryKey: PARTNER_WISHES_KEY, queryFn: async () => (await togetherApi.partnerWishes()).wishes });
}

function useWishMutation<T, R>(fn: (args: T) => Promise<R>) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: fn, onSettled: () => queryClient.invalidateQueries({ queryKey: ['wishes'] }) });
}

export function useAddWish() {
  return useWishMutation((body: WishCreate) => togetherApi.addWish(body));
}

export function useUpdateWish() {
  return useWishMutation(({ id, body }: { id: string; body: WishUpdate }) => togetherApi.updateWish(id, body));
}

export function useDeleteWish() {
  return useWishMutation((id: string) => togetherApi.deleteWish(id));
}

/** Pick a photo for a wish and upload it. Resolves to null if the picker was closed. */
export function useWishPhoto() {
  return useWishMutation(async (id: string) => {
    const photo = await pickPhoto('library');
    return photo ? togetherApi.setWishPhoto(id, photo) : null;
  });
}

export function useRemoveWishPhoto() {
  return useWishMutation((id: string) => togetherApi.removeWishPhoto(id));
}

/** "I'll get this 🎁" (claim: true) or undo. */
export function useClaimWish() {
  return useWishMutation(({ id, claim }: { id: string; claim: boolean }) =>
    claim ? togetherApi.claimWish(id) : togetherApi.unclaimWish(id),
  );
}
