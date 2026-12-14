/**
 * Phone codes (Version 3): the code step of signup, "Forgot password", and verifying an older account.
 */
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { setPendingLink } from '@/links/pending-link';

import { apiError, fakeApi, me, tokens } from '../support/fake-api';
import { peekStoredTokens, seedStoredTokens } from '../support/memory-storage';

const APP_DIR = 'src/app';
const CODE_SENT = { expires_in: 600, resend_in: 30 };

async function type(label: string, text: string) {
  await fireEvent.changeText(screen.getByLabelText(label), text);
}

async function press(name: string | RegExp) {
  await fireEvent.press(await screen.findByRole('button', { name }));
}

async function fillSignUpForm() {
  await type('Phone number', '(415) 555-0100');
  await type('Password', 'correct horse');
  await type('First name', 'Alice');
  await type('Last name', 'Nguyen');
  await press('Create account');
  await screen.findByText('Check your phone');
}

describe('signup code step', () => {
  it('shows how many tries are left for a wrong code', async () => {
    fakeApi({
      'POST /auth/signup/code': { status: 200, body: CODE_SENT },
      'POST /auth/signup': apiError(400, 'INVALID_CODE', 'That code is wrong.', { attempts_left: 3 }),
    });
    await renderRouter(APP_DIR, { initialUrl: '/sign-up' });
    await fillSignUpForm();
    await type('Code', 'nope');
    await press('Create account');
    expect(await screen.findByText('That code is wrong. 3 tries left.')).toBeOnTheScreen();
    expect(peekStoredTokens()).toBeNull();
  });

  it.each([
    ['CODE_EXPIRED', null, 'This code has expired. Get a new code.'],
    ['TOO_MANY_ATTEMPTS', null, 'Too many tries. Get a new code.'],
    ['INVALID_CODE', { attempts_left: 0 }, 'That code is wrong. Get a new code.'],
  ])('explains %s', async (code, details, message) => {
    fakeApi({
      'POST /auth/signup/code': { status: 200, body: CODE_SENT },
      'POST /auth/signup': apiError(400, code, code, details),
    });
    await renderRouter(APP_DIR, { initialUrl: '/sign-up' });
    await fillSignUpForm();
    await type('Code', 'abc');
    await press('Create account');
    expect(await screen.findByText(message)).toBeOnTheScreen();
  });

  it('asks for the code before calling the server', async () => {
    const server = fakeApi({ 'POST /auth/signup/code': { status: 200, body: CODE_SENT } });
    await renderRouter(APP_DIR, { initialUrl: '/sign-up' });
    await fillSignUpForm();
    await press('Create account');
    expect(await screen.findByText('Enter the code.')).toBeOnTheScreen();
    expect(server.keys()).not.toContain('POST /auth/signup');
  });

  it('waits before allowing a new code, then sends one', async () => {
    const server = fakeApi({ 'POST /auth/signup/code': { status: 200, body: CODE_SENT } });
    await renderRouter(APP_DIR, { initialUrl: '/sign-up' });
    await fillSignUpForm();

    const waiting = screen.getByRole('button', { name: /Send a new code in \d+s/ });
    expect(waiting).toBeDisabled();
    await act(() => jest.advanceTimersByTimeAsync(31_000));
    await press('Send a new code');

    expect(await screen.findByText('We sent you a new code.')).toBeOnTheScreen();
    expect(server.calls('POST /auth/signup/code')).toHaveLength(2);
    expect(screen.getByRole('button', { name: /Send a new code in \d+s/ })).toBeDisabled();
  });

  it('"Change number" goes back to the form with everything still filled in', async () => {
    fakeApi({ 'POST /auth/signup/code': { status: 200, body: CODE_SENT } });
    await renderRouter(APP_DIR, { initialUrl: '/sign-up' });
    await fillSignUpForm();
    await press('Change number');
    expect(await screen.findByDisplayValue('(415) 555-0100')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('Alice')).toBeOnTheScreen();
  });

  it('pressing Create account again right after going back reuses the code just sent', async () => {
    fakeApi({ 'POST /auth/signup/code': { status: 200, body: CODE_SENT } });
    await renderRouter(APP_DIR, { initialUrl: '/sign-up' });
    await fillSignUpForm();
    await press('Change number');
    const server = fakeApi({
      'POST /auth/signup/code': apiError(429, 'CODE_RECENTLY_SENT', 'Wait.', { retry_after: 20 }),
    });
    await press('Create account');
    expect(await screen.findByText('Check your phone')).toBeOnTheScreen();
    expect(server.calls('POST /auth/signup/code')).toHaveLength(1);
  });
});

describe('forgot password', () => {
  it('sends a code, sets the new password and logs in', async () => {
    const server = fakeApi({
      'POST /auth/password-reset/code': { status: 200, body: CODE_SENT },
      'POST /auth/password-reset': { status: 200, body: tokens() },
      'GET /me': { status: 200, body: me() },
      'GET /invites/current': { status: 200, body: { invite: null } },
    });
    await renderRouter(APP_DIR, { initialUrl: '/sign-in' });
    await fireEvent.press(await screen.findByText('Forgot password?'));
    await type('Phone number', '4155550100');
    await press('Send code');

    expect(await screen.findByText('If 4155550100 has an account, we sent it a code.')).toBeOnTheScreen();
    await type('Code', 'abc123');
    await type('New password', 'a new password');
    await press('Save new password');

    expect(await screen.findByText('Hi, Alice')).toBeOnTheScreen();
    expect(server.calls('POST /auth/password-reset')[0].body).toEqual({
      phone: '4155550100',
      code: 'abc123',
      new_password: 'a new password',
    });
    expect(peekStoredTokens()).not.toBeNull();
  });

  it('checks the code and password length first, then shows a wrong code', async () => {
    const server = fakeApi({
      'POST /auth/password-reset/code': { status: 200, body: CODE_SENT },
      'POST /auth/password-reset': apiError(400, 'INVALID_CODE', 'Wrong.', { attempts_left: 4 }),
    });
    await renderRouter(APP_DIR, { initialUrl: '/forgot-password' });
    await type('Phone number', '4155550100');
    await press('Send code');
    await screen.findByText('Check your phone');

    await type('New password', 'short');
    await press('Save new password');
    expect(await screen.findByText('Enter the code.')).toBeOnTheScreen();
    expect(screen.getByText('Use at least 8 characters.')).toBeOnTheScreen();
    expect(server.keys()).not.toContain('POST /auth/password-reset');

    await type('Code', 'nope');
    await type('New password', 'a new password');
    await press('Save new password');
    expect(await screen.findByText('That code is wrong. 4 tries left.')).toBeOnTheScreen();
    expect(peekStoredTokens()).toBeNull();
  });

  it('shows an invalid phone number under the field', async () => {
    fakeApi({ 'POST /auth/password-reset/code': apiError(422, 'INVALID_PHONE', 'This is not a valid phone number.') });
    await renderRouter(APP_DIR, { initialUrl: '/forgot-password' });
    await type('Phone number', '123');
    await press('Send code');
    expect(await screen.findByText('This is not a valid phone number.')).toBeOnTheScreen();
  });
});

describe('verifying an older account', () => {
  beforeEach(() => seedStoredTokens({ accessToken: 'saved-access', refreshToken: 'saved-refresh' }));

  it('shows only the verify screen, then the real home once verified', async () => {
    let verified = false;
    const server = fakeApi({
      'GET /me': () => ({ status: 200, body: me({ phone_verified: verified }) }),
      'POST /me/phone-verification/code': { status: 200, body: CODE_SENT },
      'POST /me/phone-verification': (req) => {
        if ((req.body as { code: string }).code !== 'abc123') return apiError(400, 'INVALID_CODE', 'Wrong.', { attempts_left: 4 });
        verified = true;
        return { status: 204 };
      },
      'GET /invites/current': { status: 200, body: { invite: null } },
    });
    await renderRouter(APP_DIR, { initialUrl: '/' });

    expect(await screen.findByText('Verify your phone number')).toBeOnTheScreen();
    expect(screen.getByText(/confirm that \+14155550100 is yours/)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Log out' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Profile' })).toBeNull();
    expect(server.keys()).not.toContain('GET /invites/current'); // nothing else is asked while unverified

    await press('Send code');
    await type('Code', 'nope');
    await press('Verify');
    expect(await screen.findByText('That code is wrong. 4 tries left.')).toBeOnTheScreen();

    await type('Code', 'abc123');
    await press('Verify');
    expect(await screen.findByText('Hi, Alice')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Profile' })).toBeOnTheScreen();
  });

  it('waits until verified before opening a link that was waiting', async () => {
    let verified = false;
    fakeApi({
      'GET /me': () => ({ status: 200, body: me({ phone_verified: verified }) }),
      'POST /me/phone-verification/code': { status: 200, body: CODE_SENT },
      'POST /me/phone-verification': () => {
        verified = true;
        return { status: 204 };
      },
      'GET /invites/current': { status: 200, body: { invite: null } },
      'GET /invites/tok123': { status: 200, body: { invite: null } },
    });
    setPendingLink({ kind: 'invite', token: 'tok123' });
    await renderRouter(APP_DIR, { initialUrl: '/' });
    expect(await screen.findByText('Verify your phone number')).toBeOnTheScreen();
    expect(screen).toHavePathname('/');

    await press('Send code');
    await type('Code', 'abc123');
    await press('Verify');
    await waitFor(() => expect(screen).toHavePathname('/invite/tok123'));
  });

  it('can log out without verifying', async () => {
    fakeApi({
      'GET /me': { status: 200, body: me({ phone_verified: false }) },
      'POST /auth/logout': { status: 204 },
    });
    await renderRouter(APP_DIR, { initialUrl: '/' });
    await press('Log out');
    await waitFor(() => expect(screen).toHavePathname('/welcome'));
    expect(peekStoredTokens()).toBeNull();
  });
});
