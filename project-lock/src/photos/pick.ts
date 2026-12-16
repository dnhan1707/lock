/** Picking a profile photo from the library or the camera, cropped to a square (versions/version4.md part 3). */
import * as ImagePicker from 'expo-image-picker';

import type { RawBody } from '@/api/client';

export type PhotoSource = 'library' | 'camera';

export const CAMERA_DENIED = 'Allow camera access in your phone settings to take a photo.';

/** The chosen photo, ready to upload, or null if the person cancelled. */
export async function pickPhoto(source: PhotoSource): Promise<RawBody | null> {
  if (source === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) throw new Error(CAMERA_DENIED);
  }
  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'],
    allowsEditing: true, // the phone's own square crop
    aspect: [1, 1],
    quality: 0.8,
  };
  const result =
    source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  if (result.canceled || result.assets.length === 0) return null;
  const asset = result.assets[0];
  const data = await (await fetch(asset.uri)).blob(); // works for file:// (phones) and blob: (web)
  return { data, contentType: asset.mimeType ?? 'image/jpeg' };
}
