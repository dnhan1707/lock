/**
 * A fake backend for tests: replaces global fetch and answers by "METHOD /path".
 *
 *   const api = fakeApi({
 *     'POST /auth/login': { status: 200, body: tokens() },
 *     'GET /me': (req) => ({ status: 200, body: me() }),
 *   });
 *   ...
 *   expect(api.calls('POST /auth/login')[0].body).toEqual({ phone: '...', password: '...' });
 *
 * A request with no matching route fails the test loudly, so nothing is silently unmocked.
 */
import { API_URL } from '@/config';

export type FakeRequest = {
  method: string;
  path: string;
  body: unknown;
  authorization: string | null;
  contentType: string | null;
  /** A non-JSON body (a photo upload), as sent. */
  raw: unknown;
};
export type FakeResponse = { status: number; body?: unknown; raw?: string } | 'network-error';
export type Route = FakeResponse | ((request: FakeRequest) => FakeResponse | Promise<FakeResponse>);

export function fakeApi(initialRoutes: Record<string, Route> = {}) {
  const routes: Record<string, Route> = { ...initialRoutes };
  const log: (FakeRequest & { key: string })[] = [];

  const fetchMock = jest.fn(async (url: string, init: RequestInit = {}) => {
    const method = (init.method ?? 'GET').toUpperCase();
    const path = String(url).replace(API_URL, '');
    const headers = (init.headers ?? {}) as Record<string, string>;
    const request: FakeRequest = {
      method,
      path,
      body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
      authorization: headers.Authorization ?? null,
      contentType: headers['Content-Type'] ?? null,
      raw: typeof init.body === 'string' ? undefined : init.body,
    };
    const key = `${method} ${path}`;
    log.push({ ...request, key });

    const route = routes[key];
    if (route === undefined) throw new Error(`fakeApi: no route for ${key}`);
    const result = typeof route === 'function' ? await route(request) : route;
    if (result === 'network-error') throw new TypeError('Network request failed');

    const text = result.raw ?? (result.body === undefined ? '' : JSON.stringify(result.body));
    return {
      ok: result.status >= 200 && result.status < 300,
      status: result.status,
      text: async () => text,
    } as Response;
  });
  globalThis.fetch = fetchMock as unknown as typeof fetch;

  return {
    /** Add or replace routes mid-test. */
    set(more: Record<string, Route>) {
      Object.assign(routes, more);
    },
    /** Requests made to one route, in order. */
    calls(key: string) {
      return log.filter((entry) => entry.key === key);
    },
    /** Every request, as "METHOD /path". */
    keys() {
      return log.map((entry) => entry.key);
    },
  };
}

export function apiError(status: number, code: string, message = code, details: unknown = null): FakeResponse {
  return { status, body: { code, message, details } };
}

let counter = 0;
export function tokens(): { access_token: string; refresh_token: string; token_type: 'bearer'; expires_in: number } {
  counter += 1;
  return { access_token: `access-${counter}`, refresh_token: `refresh-${counter}`, token_type: 'bearer', expires_in: 900 };
}

export function me(overrides: Record<string, unknown> = {}) {
  return {
    id: '00000000-0000-0000-0000-00000000000a',
    phone: '+14155550100',
    first_name: 'Alice',
    last_name: 'Nguyen',
    created_at: '2026-12-01T10:00:00Z',
    phone_verified: true,
    lock: null,
    lock_ended_notice: null,
    deletion: null,
    photo_url: null,
    share_photo: true,
    ...overrides,
  };
}
