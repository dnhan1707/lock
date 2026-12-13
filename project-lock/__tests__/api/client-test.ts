import { api, ApiError, getTokens, onSessionExpired, restoreTokens } from '@/api/client';

import { apiError, fakeApi } from '../support/fake-api';
import { peekStoredTokens } from '../support/memory-storage';

const SESSION = { accessToken: 'old-access', refreshToken: 'old-refresh' };

describe('requests', () => {
  it('sends the access token and parses JSON', async () => {
    restoreTokens(SESSION);
    const server = fakeApi({ 'GET /me': { status: 200, body: { id: '1' } } });
    await expect(api('GET', '/me')).resolves.toEqual({ id: '1' });
    expect(server.calls('GET /me')[0].authorization).toBe('Bearer old-access');
  });

  it('does not send a token when auth is false', async () => {
    restoreTokens(SESSION);
    const server = fakeApi({ 'POST /auth/login': { status: 200, body: {} } });
    await api('POST', '/auth/login', { body: { phone: 'x' }, auth: false });
    expect(server.calls('POST /auth/login')[0].authorization).toBeNull();
  });

  it('returns undefined for an empty 204 response', async () => {
    fakeApi({ 'POST /auth/logout': { status: 204 } });
    await expect(api('POST', '/auth/logout', { auth: false })).resolves.toBeUndefined();
  });

  it('turns the error format into an ApiError with the backend code', async () => {
    fakeApi({ 'POST /auth/signup': apiError(409, 'PHONE_TAKEN', 'Taken.', { extra: 1 }) });
    const error = await api('POST', '/auth/signup', { auth: false }).catch((e) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 409, code: 'PHONE_TAKEN', message: 'Taken.', details: { extra: 1 } });
  });

  it('handles a non-JSON error page', async () => {
    fakeApi({ 'GET /me': { status: 502, raw: '<html>Bad gateway</html>' } });
    await expect(api('GET', '/me')).rejects.toMatchObject({ status: 502, code: 'HTTP_502' });
  });

  it('reports a network failure as NETWORK_ERROR', async () => {
    fakeApi({ 'GET /me': 'network-error' });
    await expect(api('GET', '/me')).rejects.toMatchObject({ status: 0, code: 'NETWORK_ERROR' });
  });
});

describe('expired access token', () => {
  it('refreshes once, retries, and saves the new tokens', async () => {
    restoreTokens(SESSION);
    const server = fakeApi({
      'GET /me': (req) =>
        req.authorization === 'Bearer new-access'
          ? { status: 200, body: { id: '1' } }
          : apiError(401, 'INVALID_TOKEN'),
      'POST /auth/refresh': { status: 200, body: { access_token: 'new-access', refresh_token: 'new-refresh' } },
    });

    await expect(api('GET', '/me')).resolves.toEqual({ id: '1' });
    expect(server.calls('POST /auth/refresh')[0].body).toEqual({ refresh_token: 'old-refresh' });
    expect(server.calls('POST /auth/refresh')[0].authorization).toBeNull();
    expect(getTokens()).toEqual({ accessToken: 'new-access', refreshToken: 'new-refresh' });
    expect(peekStoredTokens()).toEqual({ accessToken: 'new-access', refreshToken: 'new-refresh' });
  });

  it('shares ONE refresh between requests that expire together', async () => {
    // Sending the same refresh token twice would make the backend log the user out everywhere.
    restoreTokens(SESSION);
    let releaseRefresh: () => void = () => {};
    const refreshGate = new Promise<void>((resolve) => (releaseRefresh = resolve));
    const server = fakeApi({
      'GET /me': (req) =>
        req.authorization === 'Bearer new-access' ? { status: 200, body: 'ok' } : apiError(401, 'INVALID_TOKEN'),
      'POST /auth/refresh': async () => {
        await refreshGate;
        return { status: 200, body: { access_token: 'new-access', refresh_token: 'new-refresh' } };
      },
    });

    const all = Promise.all([api('GET', '/me'), api('GET', '/me'), api('GET', '/me')]);
    await new Promise((r) => setTimeout(r, 10));
    releaseRefresh();
    await expect(all).resolves.toEqual(['ok', 'ok', 'ok']);
    expect(server.calls('POST /auth/refresh')).toHaveLength(1);
  });

  it('ends the session when the refresh token is rejected', async () => {
    restoreTokens(SESSION);
    const expired = jest.fn();
    onSessionExpired(expired);
    fakeApi({
      'GET /me': apiError(401, 'INVALID_TOKEN'),
      'POST /auth/refresh': apiError(401, 'INVALID_REFRESH_TOKEN'),
    });

    await expect(api('GET', '/me')).rejects.toMatchObject({ code: 'SESSION_EXPIRED' });
    expect(expired).toHaveBeenCalledTimes(1);
    expect(getTokens()).toBeNull();
    expect(peekStoredTokens()).toBeNull();
  });

  it('keeps the session when the refresh fails because the phone is offline', async () => {
    restoreTokens(SESSION);
    const expired = jest.fn();
    onSessionExpired(expired);
    fakeApi({ 'GET /me': apiError(401, 'INVALID_TOKEN'), 'POST /auth/refresh': 'network-error' });

    await expect(api('GET', '/me')).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
    expect(expired).not.toHaveBeenCalled();
    expect(getTokens()).toEqual(SESSION);
  });

  it('does not refresh for other 401 errors', async () => {
    restoreTokens(SESSION);
    const server = fakeApi({ 'GET /me': apiError(401, 'NOT_AUTHENTICATED') });
    await expect(api('GET', '/me')).rejects.toMatchObject({ code: 'NOT_AUTHENTICATED' });
    expect(server.calls('POST /auth/refresh')).toHaveLength(0);
  });

  it('retries only once, never loops', async () => {
    restoreTokens(SESSION);
    const server = fakeApi({
      'GET /me': apiError(401, 'INVALID_TOKEN'), // still rejected after refreshing
      'POST /auth/refresh': { status: 200, body: { access_token: 'a2', refresh_token: 'r2' } },
    });
    await expect(api('GET', '/me')).rejects.toMatchObject({ code: 'INVALID_TOKEN' });
    expect(server.calls('GET /me')).toHaveLength(2);
    expect(server.calls('POST /auth/refresh')).toHaveLength(1);
  });
});
