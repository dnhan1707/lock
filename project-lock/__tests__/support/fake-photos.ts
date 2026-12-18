/**
 * A fake photo picker. Tests decide what the person picks:
 *   picker.next = 'photo';     // a photo (the default)
 *   picker.next = 'cancel';    // closes the picker
 *   picker.next = 'no-camera'; // camera access denied
 */
import type { RawBody } from '@/api/client';
import type { PhotoSource } from '@/photos/pick';

export const PICKED: RawBody = { data: { fake: 'photo-bytes' } as unknown as Blob, contentType: 'image/jpeg' };

export const picker = {
  next: 'photo' as 'photo' | 'cancel' | 'no-camera',
  sources: [] as PhotoSource[],
  reset() {
    this.next = 'photo';
    this.sources = [];
  },
};

export const pickModule = {
  CAMERA_DENIED: 'Allow camera access in your phone settings to take a photo.',
  pickPhoto: jest.fn(async (source: PhotoSource) => {
    picker.sources.push(source);
    if (picker.next === 'cancel') return null;
    if (picker.next === 'no-camera' && source === 'camera') throw new Error(pickModule.CAMERA_DENIED);
    return PICKED;
  }),
};
