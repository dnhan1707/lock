/**
 * Every URL that opens the app passes through here first (Expo Router "native intent").
 * Invite links are normalized to the /invite/<token> route; anything else is left alone.
 */
import { invitePath, inviteTokenFromUrl } from '@/invites/invite-link';

export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    const token = inviteTokenFromUrl(path);
    return token ? invitePath(token) : path;
  } catch {
    return '/';
  }
}
