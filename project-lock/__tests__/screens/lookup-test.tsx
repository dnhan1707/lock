/** Looking someone up by phone number (Version 3). */
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { apiError, fakeApi, me } from '../support/fake-api';
import { seedStoredTokens } from '../support/memory-storage';

const APP_DIR = 'src/app';
const BOB_KEY = 'GET /users/lookup?phone=4155550101';

function profile(overrides: Record<string, unknown> = {}) {
  return {
    first_name: 'Bob',
    last_name: 'Tran',
    status: 'locked',
    locked_since: '2026-12-01T10:00:00Z',
    past_locks: [{ lasted_days: 130 }, { lasted_days: 0 }],
    is_me: false,
    joined_at: '2026-03-09T14:30:00Z',
    leaving: false,
    ...overrides,
  };
}

async function type(label: string, text: string) {
  await fireEvent.changeText(screen.getByLabelText(label), text);
}

async function press(name: string) {
  await fireEvent.press(await screen.findByRole('button', { name }));
}

beforeEach(() => seedStoredTokens({ accessToken: 'saved-access', refreshToken: 'saved-refresh' }));

it('finds someone from home and shows only status and how long past locks lasted', async () => {
  const server = fakeApi({
    'GET /me': { status: 200, body: me() },
    'GET /invites/current': { status: 200, body: { invite: null } },
    [BOB_KEY]: { status: 200, body: { profile: profile() } },
  });
  await renderRouter(APP_DIR, { initialUrl: '/' });
  await press('Look someone up');
  await type('Phone number', '4155550101');
  await press('Search');

  expect(await screen.findByText('Bob Tran')).toBeOnTheScreen();
  expect(screen.getByText(/^Locked since /)).toBeOnTheScreen();
  expect(screen.getByText('2 past locks')).toBeOnTheScreen();
  expect(screen.getByText('4 months')).toBeOnTheScreen();
  expect(screen.getByText('Less than a day')).toBeOnTheScreen();
  expect(screen.getByText('Joined March 2026')).toBeOnTheScreen();
  expect(screen.queryByText(/Leaving Lock/)).toBeNull();
  expect(screen.queryByText('This is what others see.')).toBeNull();
  expect(server.calls(BOB_KEY)).toHaveLength(1);
});

it('shows "Leaving Lock" while their account is being deleted (Version 4)', async () => {
  fakeApi({
    [BOB_KEY]: {
      status: 200,
      body: { profile: profile({ status: 'single', locked_since: null, past_locks: [], leaving: true }) },
    },
  });
  await renderRouter(APP_DIR, { initialUrl: '/lookup' });
  await type('Phone number', '4155550101');
  await press('Search');
  expect(await screen.findByText('Single · Leaving Lock')).toBeOnTheScreen();
});

it('encodes the number so a "+" survives the URL', async () => {
  const key = 'GET /users/lookup?phone=%2B1%20415%20555%200101';
  const server = fakeApi({ [key]: { status: 200, body: { profile: profile({ status: 'single', locked_since: null, past_locks: [] }) } } });
  await renderRouter(APP_DIR, { initialUrl: '/lookup' });
  await type('Phone number', '+1 415 555 0101');
  await press('Search');
  expect(await screen.findByText('Single')).toBeOnTheScreen();
  expect(screen.getByText('No past locks')).toBeOnTheScreen();
  expect(server.calls(key)).toHaveLength(1);
});

it('says when no one has the number', async () => {
  fakeApi({ [BOB_KEY]: { status: 200, body: { profile: null } } });
  await renderRouter(APP_DIR, { initialUrl: '/lookup' });
  await type('Phone number', '4155550101');
  await press('Search');
  expect(await screen.findByText('No one on Lock has this number.')).toBeOnTheScreen();
});

it('checks for an empty number, and shows an invalid one under the field', async () => {
  const server = fakeApi({
    'GET /users/lookup?phone=123': apiError(422, 'INVALID_PHONE', 'This is not a valid phone number.'),
  });
  await renderRouter(APP_DIR, { initialUrl: '/lookup' });
  await press('Search');
  expect(await screen.findByText('Enter a phone number.')).toBeOnTheScreen();
  // Nothing was looked up (the tab bar's own GET /me doesn't count).
  expect(server.keys().filter((k) => k.startsWith('GET /users/lookup'))).toEqual([]);

  await type('Phone number', '123');
  await press('Search');
  expect(await screen.findByText('This is not a valid phone number.')).toBeOnTheScreen();
  // It belongs to the field: editing the number clears it.
  await type('Phone number', '1234');
  expect(screen.queryByText('This is not a valid phone number.')).toBeNull();
});

it('shows the hourly limit message', async () => {
  fakeApi({
    [BOB_KEY]: apiError(429, 'TOO_MANY_LOOKUPS', "You've looked up a lot of numbers. Try again later.", {
      retry_after: 600,
    }),
  });
  await renderRouter(APP_DIR, { initialUrl: '/lookup' });
  await type('Phone number', '4155550101');
  await press('Search');
  expect(await screen.findByText("You've looked up a lot of numbers. Try again later.")).toBeOnTheScreen();
});

it('"See what others see" on the profile looks up your own number', async () => {
  const own = 'GET /users/lookup?phone=%2B14155550100';
  fakeApi({
    'GET /me': { status: 200, body: me() },
    'GET /me/history': { status: 200, body: { entries: [] } },
    [own]: {
      status: 200,
      body: { profile: profile({ first_name: 'Alice', last_name: 'Nguyen', status: 'single', locked_since: null, is_me: true }) },
    },
  });
  await renderRouter(APP_DIR, { initialUrl: '/profile' });
  expect(
    await screen.findByText('Anyone with your number can see your status and how long your past locks lasted.'),
  ).toBeOnTheScreen();
  await press('See what others see');
  expect(await screen.findByText('This is what others see.')).toBeOnTheScreen();
  await waitFor(() => expect(screen).toHavePathname('/lookup'));
});

it('tells people at signup that their status can be looked up', async () => {
  fakeApi();
  seedStoredTokens(null); // signed out
  await renderRouter(APP_DIR, { initialUrl: '/sign-up' });
  expect(
    await screen.findByText(
      "Anyone who has your phone number can see whether you're single or locked, and how long your past locks lasted.",
    ),
  ).toBeOnTheScreen();
});
