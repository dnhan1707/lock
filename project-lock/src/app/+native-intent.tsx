/**
 * Every URL that opens the app passes through here first (Expo Router "native intent").
 * Invite and breakup links are normalized to their routes; anything else is left alone.
 */
import { linkPath, parseLink } from '@/links/link';

export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    const link = parseLink(path);
    return link ? linkPath(link) : path;
  } catch {
    return '/';
  }
}
