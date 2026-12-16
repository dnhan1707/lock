/** Your profile photo, sharing it with your partner's profile, and reporting a photo (versions/version4.md part 3). */
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { photosApi } from '@/api/endpoints';
import type { MeResponse, PhotoReportReason } from '@/api/types';
import { pickPhoto, type PhotoSource } from '@/photos/pick';

import { ME_KEY } from './use-me';

/** Pick a photo and upload it. Resolves to null if the person cancelled the picker. */
export function useUploadPhoto() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (source: PhotoSource) => {
      const photo = await pickPhoto(source);
      return photo ? photosApi.upload(photo) : null;
    },
    onSuccess: (result) => {
      if (!result) return;
      queryClient.setQueryData<MeResponse>(ME_KEY, (me) => (me ? { ...me, photo_url: result.photo_url } : me));
      void queryClient.invalidateQueries(); // lookups show the new face too
    },
  });
}

export function useRemovePhoto() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: photosApi.remove,
    onSuccess: () => {
      queryClient.setQueryData<MeResponse>(ME_KEY, (me) => (me ? { ...me, photo_url: null } : me));
      void queryClient.invalidateQueries();
    },
  });
}

export function useSetPhotoSharing() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: photosApi.setSharing,
    onMutate: (share) => {
      queryClient.setQueryData<MeResponse>(ME_KEY, (me) => (me ? { ...me, share_photo: share } : me));
    },
    onSettled: () => queryClient.invalidateQueries(),
  });
}

export function useReportPhoto(key: string) {
  return useMutation({ mutationFn: (reason: PhotoReportReason) => photosApi.report(key, reason) });
}
