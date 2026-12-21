import { API_URL } from '@/config';

/** The backend gives relative, expiring photo links ("/photos/<key>?expires=…&sig=…"). */
export function photoSource(photoUrl: string): string {
  return `${API_URL}${photoUrl}`;
}

/** The photo's key, for reporting it: the part between "/photos/" and "?". */
export function photoKey(photoUrl: string): string {
  return photoUrl.split('?')[0].split('/').pop() ?? '';
}
