/**
 * Invite links look like projectlock://invite/<token> (built by the backend). Depending on the platform,
 * the URL the app receives may treat "invite" as the host rather than the path, so the token is pulled
 * out by pattern instead of trusting the route matching.
 */
const INVITE_PATTERN = /(?:^|[/:])invite\/([A-Za-z0-9_-]+)/;

export function inviteTokenFromUrl(url: string): string | null {
  const match = INVITE_PATTERN.exec(url);
  return match ? match[1] : null;
}

export function invitePath(token: string): `/invite/${string}` {
  return `/invite/${token}`;
}
