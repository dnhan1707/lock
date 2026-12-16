/**
 * Links that open the app: invites (projectlock://invite/<token>) and "end it together" requests
 * (projectlock://breakup/<token>), built by the backend. Depending on the platform, the URL the app
 * receives may treat "invite" as the host rather than the path, so the token is pulled out by pattern.
 */
export type LinkKind = 'invite' | 'breakup';
export type AppLink = { kind: LinkKind; token: string };

const LINK_PATTERN = /(?:^|[/:])(invite|breakup)\/([A-Za-z0-9_-]+)/;

export function parseLink(url: string): AppLink | null {
  const match = LINK_PATTERN.exec(url);
  return match ? { kind: match[1] as LinkKind, token: match[2] } : null;
}

export function linkPath({ kind, token }: AppLink): `/invite/${string}` | `/breakup/${string}` {
  return kind === 'invite' ? `/invite/${token}` : `/breakup/${token}`;
}
