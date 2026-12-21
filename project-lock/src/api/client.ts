/**
 * The one place that talks HTTP. It:
 * - adds the access token to every request,
 * - turns error responses into ApiError with the backend's stable `code`,
 * - when the access token has expired (401 INVALID_TOKEN), refreshes it ONCE and retries,
 *   even if many requests expire at the same moment (they share one refresh call),
 * - tells the app the session is over when refreshing fails.
 *
 * Sending the same refresh token twice makes the backend log the user out everywhere (it looks like theft),
 * which is why concurrent refreshes must share one call.
 */
import { clearTokens, saveTokens, type StoredTokens } from '@/auth/token-storage';
import { API_URL } from '@/config';

import type { ErrorBody, TokenResponse } from './types';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;

  constructor(status: number, code: string, message: string, details: unknown = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function isApiError(error: unknown, code?: string): error is ApiError {
  return error instanceof ApiError && (code === undefined || error.code === code);
}

// --- Session state (in memory, mirrored to token storage) -----------------------------------

let tokens: StoredTokens | null = null;
type RefreshResult = 'refreshed' | 'expired' | 'offline';
let refreshInFlight: Promise<RefreshResult> | null = null;
let sessionExpiredListener: (() => void) | null = null;

export function getTokens(): StoredTokens | null {
  return tokens;
}

/** Called after login/signup (with tokens) and on logout (with null). Persists the change. */
export async function setTokens(next: StoredTokens | null): Promise<void> {
  tokens = next;
  if (next) await saveTokens(next);
  else await clearTokens();
}

/** Restore tokens read from storage at startup, without writing them back. */
export function restoreTokens(stored: StoredTokens | null): void {
  tokens = stored;
}

export function onSessionExpired(listener: (() => void) | null): void {
  sessionExpiredListener = listener;
}

export function toStoredTokens(response: TokenResponse): StoredTokens {
  return { accessToken: response.access_token, refreshToken: response.refresh_token };
}

// --- Requests -------------------------------------------------------------------------------

/** A file sent as the request body itself (a photo upload), instead of JSON. */
export type RawBody = { data: Blob; contentType: string };

type RequestOptions = {
  body?: unknown;
  raw?: RawBody;
  /** Send the access token and refresh it when expired. Default true. */
  auth?: boolean;
};

export async function api<T>(method: string, path: string, options: RequestOptions = {}): Promise<T> {
  const auth = options.auth ?? true;
  const response = await send(method, path, options, auth ? tokens?.accessToken : undefined);

  if (response.status === 401 && auth && tokens) {
    const error = await toApiError(response);
    if (error.code !== 'INVALID_TOKEN') throw error;
    const result = await refreshOnce();
    if (result === 'offline') {
      throw new ApiError(0, 'NETWORK_ERROR', "Can't reach the server. Check your connection and try again.");
    }
    if (result === 'expired') {
      throw new ApiError(401, 'SESSION_EXPIRED', 'Your session expired. Log in again.');
    }
    return parse<T>(await send(method, path, options, tokens?.accessToken));
  }
  return parse<T>(response);
}

async function send(method: string, path: string, options: RequestOptions, accessToken?: string): Promise<Response> {
  const { body, raw } = options;
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (raw) headers['Content-Type'] = raw.contentType;
  else if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  try {
    return await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: raw ? raw.data : body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', "Can't reach the server. Check your connection and try again.");
  }
}

async function parse<T>(response: Response): Promise<T> {
  if (!response.ok) throw await toApiError(response);
  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

async function toApiError(response: Response): Promise<ApiError> {
  let body: Partial<ErrorBody> = {};
  try {
    body = JSON.parse(await response.text());
  } catch {
    // not JSON (a proxy error page, for example)
  }
  return new ApiError(
    response.status,
    body.code ?? `HTTP_${response.status}`,
    body.message ?? 'Something went wrong. Please try again.',
    body.details ?? null,
  );
}

function refreshOnce(): Promise<RefreshResult> {
  refreshInFlight ??= doRefresh().finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

async function doRefresh(): Promise<RefreshResult> {
  const refreshToken = tokens?.refreshToken;
  if (!refreshToken) return 'expired';
  try {
    const result = await api<TokenResponse>('POST', '/auth/refresh', {
      body: { refresh_token: refreshToken },
      auth: false,
    });
    await setTokens(toStoredTokens(result));
    return 'refreshed';
  } catch (error) {
    if (isApiError(error, 'NETWORK_ERROR')) return 'offline'; // keep the tokens, try again later
    await setTokens(null);
    sessionExpiredListener?.();
    return 'expired';
  }
}

/** For tests only: forget all session state between tests. */
export function resetClientForTests(): void {
  tokens = null;
  refreshInFlight = null;
  sessionExpiredListener = null;
}
