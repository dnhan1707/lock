/**
 * The real app (every route in src/app) rendered with a fake backend: sign up, sign in, restore a session,
 * log out, and an expired session.
 */
import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';

import { apiError, fakeApi, me, tokens } from '../support/fake-api';
import { peekStoredTokens, seedStoredTokens } from '../support/memory-storage';

const APP_DIR = 'src/app';
const CODE_SENT = { expires_in: 600, resend_in: 30 };

async function openApp(initialUrl = '/') {
  await renderRouter(APP_DIR, { initialUrl });
}

async function type(label: string, text: string) {
  await fireEvent.changeText(screen.getByLabelText(label), text);
}

/** Tap one of the tabs along the bottom (Home, Look up, Profile). */
async function openTab(name: string) {
  await fireEvent.press(await screen.findByRole('tab', { name }));
}

async function press(name: string) {
  await fireEvent.press(screen.getByRole('button', { name }));
}

describe('signed out', () => {
  it('opens on the welcome screen, even when a protected route is requested', async () => {
    fakeApi();
    await openApp('/');
    expect(await screen.findByText('Lock')).toBeOnTheScreen();
    expect(screen).toHavePathname('/welcome');
  });

  it('signs up with a code and lands on home', async () => {
    const server = fakeApi({
      'POST /auth/signup/code': { status: 200, body: CODE_SENT },
      'POST /auth/signup': { status: 201, body: tokens() },
      'GET /me': { status: 200, body: me() },
      'GET /invites/current': { status: 200, body: { invite: null } },
    });
    await openApp();
    await press('Create account');

    await type('Phone number', '(415) 555-0100');
    await type('Password', 'correct horse');
    await type('First name', 'Alice');
    await type('Last name', 'Nguyen');
    await press('Create account');

    // Step 2: the code.
    expect(await screen.findByText('Enter the code we sent to (415) 555-0100.')).toBeOnTheScreen();
    expect(server.calls('POST /auth/signup/code')[0].body).toEqual({ phone: '(415) 555-0100' });
    expect(server.keys()).not.toContain('POST /auth/signup'); // no account until the code is entered
    await type('Code', 'abc123');
    await press('Create account');

    expect(await screen.findByText('Hi, Alice')).toBeOnTheScreen();
    expect(screen.getByText("You're not locked to anyone yet.")).toBeOnTheScreen();
    expect(screen).toHavePathname('/');
    expect(server.calls('POST /auth/signup')[0].body).toEqual({
      phone: '(415) 555-0100',
      password: 'correct horse',
      first_name: 'Alice',
      last_name: 'Nguyen',
      code: 'abc123',
    });
    expect(peekStoredTokens()).not.toBeNull(); // stays logged in after an app restart
  });

  it('checks the form before calling the server', async () => {
    const server = fakeApi();
    await openApp('/sign-up');
    await type('Password', 'short');
    await press('Create account');

    expect(await screen.findByText('Enter your phone number.')).toBeOnTheScreen();
    expect(screen.getByText('Use at least 8 characters.')).toBeOnTheScreen();
    expect(screen.getByText('Enter your first name.')).toBeOnTheScreen();
    expect(server.keys()).toEqual([]);
  });

  it('shows "phone taken" under the phone field', async () => {
    fakeApi({
      'POST /auth/signup/code': apiError(409, 'PHONE_TAKEN', 'An account with this phone number already exists.'),
    });
    await openApp('/sign-up');
    await type('Phone number', '+1 415 555 0100');
    await type('Password', 'correct horse');
    await type('First name', 'A');
    await type('Last name', 'B');
    await press('Create account');

    expect(await screen.findByText('An account with this phone number already exists.')).toBeOnTheScreen();
    expect(screen).toHavePathname('/sign-up');
  });

  it('maps server validation errors to their fields, back on the form', async () => {
    fakeApi({
      'POST /auth/signup/code': { status: 200, body: CODE_SENT },
      'POST /auth/signup': apiError(422, 'VALIDATION_ERROR', 'Request is invalid.', [
        { loc: ['body', 'first_name'], msg: 'String should have at most 50 characters', type: 'string_too_long' },
      ]),
    });
    await openApp('/sign-up');
    await type('Phone number', '+1 415 555 0100');
    await type('Password', 'correct horse');
    await type('First name', 'A');
    await type('Last name', 'B');
    await press('Create account');
    await type('Code', 'abc123');
    await press('Create account');
    expect(await screen.findByText('String should have at most 50 characters')).toBeOnTheScreen();
    expect(screen.getByLabelText('First name')).toBeOnTheScreen();
  });

  it('signs in', async () => {
    const server = fakeApi({
      'POST /auth/login': { status: 200, body: tokens() },
      'GET /me': { status: 200, body: me({ first_name: 'Bob' }) },
      'GET /invites/current': { status: 200, body: { invite: null } },
    });
    await openApp();
    await press('I already have an account');
    await type('Phone number', '4155550100');
    await type('Password', 'correct horse');
    await press('Sign in');

    expect(await screen.findByText('Hi, Bob')).toBeOnTheScreen();
    expect(server.calls('POST /auth/login')[0].body).toEqual({ phone: '4155550100', password: 'correct horse' });
  });

  it('shows the error for wrong credentials and stays on the form', async () => {
    fakeApi({ 'POST /auth/login': apiError(401, 'INVALID_CREDENTIALS', 'Phone number or password is wrong.') });
    await openApp('/sign-in');
    await type('Phone number', '4155550100');
    await type('Password', 'nope nope');
    await press('Sign in');

    expect(await screen.findByText('Phone number or password is wrong.')).toBeOnTheScreen();
    expect(screen).toHavePathname('/sign-in');
    expect(peekStoredTokens()).toBeNull();
  });

  it('shows a clear message when the server is unreachable', async () => {
    fakeApi({ 'POST /auth/login': 'network-error' });
    await openApp('/sign-in');
    await type('Phone number', '4155550100');
    await type('Password', 'correct horse');
    await press('Sign in');
    expect(await screen.findByText(/Can't reach the server/)).toBeOnTheScreen();
  });
});

describe('signed in', () => {
  beforeEach(() => seedStoredTokens({ accessToken: 'saved-access', refreshToken: 'saved-refresh' }));

  it('restores the saved session at startup and goes straight home', async () => {
    const server = fakeApi({
      'GET /me': { status: 200, body: me() },
      'GET /invites/current': { status: 200, body: { invite: null } },
    });
    await openApp('/');
    expect(await screen.findByText('Hi, Alice')).toBeOnTheScreen();
    expect(server.calls('GET /me')[0].authorization).toBe('Bearer saved-access');
  });

  it('cannot open the sign-in screen while logged in', async () => {
    fakeApi({
      'GET /me': { status: 200, body: me() },
      'GET /invites/current': { status: 200, body: { invite: null } },
    });
    await openApp('/sign-in');
    expect(await screen.findByText('Hi, Alice')).toBeOnTheScreen();
    expect(screen).toHavePathname('/');
  });

  it('shows the lock when locked', async () => {
    fakeApi({
      'GET /me': {
        status: 200,
        body: me({
          lock: {
            relationship_id: 'r1',
            locked_at: '2026-12-01T10:00:00Z',
            partner: { id: 'b', first_name: 'Bob', last_name: 'Tran' },
          },
        }),
      },
    });
    await openApp('/');
    expect(await screen.findByText('Alice & Bob')).toBeOnTheScreen();
  });

  it('logs out: tells the server, forgets the tokens, returns to welcome', async () => {
    const server = fakeApi({
      'GET /me': { status: 200, body: me() },
      'GET /invites/current': { status: 200, body: { invite: null } },
      'GET /me/history': { status: 200, body: { entries: [] } },
      'POST /auth/logout': { status: 204 },
    });
    await openApp('/');
    await screen.findByText('Hi, Alice');
    await openTab('Profile');
    await screen.findByText('Single');
    await press('Log out');

    expect(await screen.findByText('I already have an account')).toBeOnTheScreen();
    expect(screen).toHavePathname('/welcome');
    expect(server.calls('POST /auth/logout')[0].body).toEqual({ refresh_token: 'saved-refresh' });
    expect(peekStoredTokens()).toBeNull();
  });

  it('logs out locally even if the server cannot be reached', async () => {
    fakeApi({
      'GET /me': { status: 200, body: me() },
      'GET /invites/current': { status: 200, body: { invite: null } },
      'GET /me/history': { status: 200, body: { entries: [] } },
      'POST /auth/logout': 'network-error',
    });
    await openApp('/');
    await screen.findByText('Hi, Alice');
    await openTab('Profile');
    await screen.findByText('Single');
    await press('Log out');
    expect(await screen.findByText('I already have an account')).toBeOnTheScreen();
    expect(peekStoredTokens()).toBeNull();
  });

  it('returns to welcome when the session has expired for good', async () => {
    fakeApi({
      'GET /me': apiError(401, 'INVALID_TOKEN'),
      'POST /auth/refresh': apiError(401, 'INVALID_REFRESH_TOKEN'),
    });
    await openApp('/');
    expect(await screen.findByText('I already have an account')).toBeOnTheScreen();
    expect(peekStoredTokens()).toBeNull();
  });

  it('offers a retry when home cannot load', async () => {
    const server = fakeApi({ 'GET /me': { status: 500, body: { code: 'INTERNAL', message: 'Server error.' } } });
    await openApp('/');
    // Server errors are retried twice with backoff (about 3 s) before the error shows.
    expect(await screen.findByText('Server error.', {}, { timeout: 8000 })).toBeOnTheScreen();
    expect(server.calls('GET /me')).toHaveLength(3);
    server.set({
      'GET /me': { status: 200, body: me() },
      'GET /invites/current': { status: 200, body: { invite: null } },
    });
    await press('Try again');
    expect(await screen.findByText('Hi, Alice')).toBeOnTheScreen();
  }, 15000);
});
