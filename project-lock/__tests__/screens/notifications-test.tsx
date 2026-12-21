/** Push notifications (Version 4 part 1): the "Turn on notifications?" card, connecting the phone, logout. */
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { fakeApi, me } from '../support/fake-api';
import { phone } from '../support/fake-notifications';
import { seedStoredTokens } from '../support/memory-storage';

const APP_DIR = 'src/app';
const CARD = '🔔 Turn on notifications?';

function home(overrides: Record<string, unknown> = {}) {
  return fakeApi({
    'GET /me': { status: 200, body: me(overrides) },
    'GET /invites/current': { status: 200, body: { invite: null } },
    'PUT /me/push-token': { status: 204 },
    'POST /auth/logout': { status: 204 },
  });
}

/** Tap one of the tabs along the bottom (Home, Look up, Profile). */
async function openTab(name: string) {
  await fireEvent.press(await screen.findByRole('tab', { name }));
}

async function press(name: string) {
  await fireEvent.press(await screen.findByRole('button', { name }));
}

async function settle() {
  // Let the permission checks and the quiet registration finish (the router tests run on fake timers).
  await act(() => jest.advanceTimersByTimeAsync(100));
}

beforeEach(() => seedStoredTokens({ accessToken: 'saved-access', refreshToken: 'saved-refresh' }));

it('asks nicely first, then connects the phone when allowed', async () => {
  phone.permission = 'undetermined';
  const server = home();
  await renderRouter(APP_DIR, { initialUrl: '/' });

  expect(await screen.findByText(CARD)).toBeOnTheScreen();
  expect(phone.asked).toBe(0); // no popup until the user taps
  await press('Turn on');

  await waitFor(() => expect(screen.queryByText(CARD)).toBeNull());
  expect(phone.asked).toBe(1);
  expect(server.calls('PUT /me/push-token').map((c) => c.body)).toEqual([{ token: 'ExponentPushToken[this-phone]' }]);
});

it('hides the card and connects nothing when the phone popup is refused', async () => {
  phone.permission = 'undetermined';
  phone.answer = 'denied';
  const server = home();
  await renderRouter(APP_DIR, { initialUrl: '/' });
  await press('Turn on');
  await waitFor(() => expect(screen.queryByText(CARD)).toBeNull());
  expect(server.calls('PUT /me/push-token')).toHaveLength(0);
});

it('"Not now" hides the card for good on this phone', async () => {
  phone.permission = 'undetermined';
  const server = home();
  await renderRouter(APP_DIR, { initialUrl: '/' });
  await press('Not now');
  await waitFor(() => expect(screen.queryByText(CARD)).toBeNull());
  expect(phone.dismissed).toBe(true);
  expect(phone.asked).toBe(0);
  expect(server.calls('PUT /me/push-token')).toHaveLength(0);
});

it('does not show the card again after "Not now"', async () => {
  phone.permission = 'undetermined';
  phone.dismissed = true;
  home();
  await renderRouter(APP_DIR, { initialUrl: '/' });
  expect(await screen.findByRole('tab', { name: 'Profile' })).toBeOnTheScreen();
  await settle();
  expect(screen.queryByText(CARD)).toBeNull();
});

it('connects quietly, without the card, when notifications are already allowed', async () => {
  phone.permission = 'granted';
  const server = home();
  await renderRouter(APP_DIR, { initialUrl: '/' });
  await waitFor(() => expect(server.calls('PUT /me/push-token')).toHaveLength(1));
  expect(screen.queryByText(CARD)).toBeNull();
  expect(phone.asked).toBe(0);
});

it('shows no card on something that is not a real phone (web, simulator)', async () => {
  phone.permission = 'undetermined';
  phone.isDevice = false;
  home();
  await renderRouter(APP_DIR, { initialUrl: '/' });
  expect(await screen.findByRole('tab', { name: 'Profile' })).toBeOnTheScreen();
  await settle();
  expect(screen.queryByText(CARD)).toBeNull();
});

it('connects nothing on something that is not a real phone', async () => {
  phone.permission = 'granted';
  phone.isDevice = false;
  const server = home();
  await renderRouter(APP_DIR, { initialUrl: '/' });
  expect(await screen.findByRole('tab', { name: 'Profile' })).toBeOnTheScreen();
  await settle();
  expect(server.calls('PUT /me/push-token')).toHaveLength(0);
});

it('shows no card before the number is verified', async () => {
  phone.permission = 'undetermined';
  home({ phone_verified: false });
  await renderRouter(APP_DIR, { initialUrl: '/' });
  expect(await screen.findByText('Verify your phone number')).toBeOnTheScreen();
  await settle();
  expect(screen.queryByText(CARD)).toBeNull();
});

it('connects nothing before the number is verified', async () => {
  phone.permission = 'granted';
  const server = home({ phone_verified: false });
  await renderRouter(APP_DIR, { initialUrl: '/' });
  expect(await screen.findByText('Verify your phone number')).toBeOnTheScreen();
  await settle();
  expect(screen.queryByText(CARD)).toBeNull();
  expect(server.calls('PUT /me/push-token')).toHaveLength(0);
});

it('logging out tells the backend to forget this phone', async () => {
  phone.permission = 'granted';
  const server = home();
  await renderRouter(APP_DIR, { initialUrl: '/' });
  await waitFor(() => expect(server.calls('PUT /me/push-token')).toHaveLength(1));
  await openTab('Profile');
  await press('Log out');
  await waitFor(() => expect(server.calls('POST /auth/logout')).toHaveLength(1));
  expect(server.calls('POST /auth/logout')[0].body).toEqual({
    refresh_token: 'saved-refresh',
    push_token: 'ExponentPushToken[this-phone]',
  });
});

it('still logs out normally when the phone could not be connected', async () => {
  phone.permission = 'granted';
  const server = home();
  server.set({ 'PUT /me/push-token': 'network-error' });
  await renderRouter(APP_DIR, { initialUrl: '/' });
  await waitFor(() => expect(server.calls('PUT /me/push-token')).toHaveLength(1));
  await openTab('Profile');
  await press('Log out');
  await waitFor(() => expect(server.calls('POST /auth/logout')).toHaveLength(1));
  expect(server.calls('POST /auth/logout')[0].body).toEqual({ refresh_token: 'saved-refresh' });
});

it('refreshes the screen at once when a notification arrives', async () => {
  const server = home();
  await renderRouter(APP_DIR, { initialUrl: '/' });
  expect(await screen.findByRole('tab', { name: 'Profile' })).toBeOnTheScreen();
  const before = server.calls('GET /me').length;

  await act(async () => phone.receive());
  await waitFor(() => expect(server.calls('GET /me').length).toBeGreaterThan(before));
});

it('tapping a notification opens home', async () => {
  const server = home();
  await renderRouter(APP_DIR, { initialUrl: '/profile' });
  expect(await screen.findByRole('button', { name: 'Log out' })).toBeOnTheScreen();
  const before = server.calls('GET /me').length;

  await act(async () => phone.tap());
  await waitFor(() => expect(screen).toHavePathname('/'));
  expect(server.calls('GET /me').length).toBeGreaterThan(before);
});
