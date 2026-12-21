/** The tabs along the bottom: Home, Look up, Profile (versions/version5.md, "Tabs"). */
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { fakeApi, me } from '../support/fake-api';
import { seedStoredTokens } from '../support/memory-storage';

const APP_DIR = 'src/app';
const BOB = { id: 'b', first_name: 'Bob', last_name: 'Tran', photo_url: null };

function lockedMe() {
  return me({
    lock: { relationship_id: 'r', locked_at: '2026-12-01T10:00:00Z', partner: BOB, my_mood: null, partner_mood: null },
  });
}

function server(meBody: unknown) {
  return fakeApi({
    'GET /me': { status: 200, body: meBody },
    'GET /me/history': { status: 200, body: { entries: [] } },
    'GET /invites/current': { status: 200, body: { invite: null } },
    'GET /lock/breakup-requests/current': { status: 200, body: { request: null } },
    'GET /users/lookup?phone=%2B14155550100': {
      status: 200,
      body: {
        profile: {
          first_name: 'Alice',
          last_name: 'Nguyen',
          photo_url: null,
          photo_is_own: true,
          status: 'single',
          locked_since: null,
          past_locks: [],
          joined_at: '2026-03-01T00:00:00Z',
          leaving: false,
          is_me: true,
        },
      },
    },
  });
}

const tab = (name: string) => screen.findByRole('tab', { name });
async function openTab(name: string) {
  await fireEvent.press(await tab(name));
}

/** The navigation headers on screen (drawn natively, so they show up as settings, not text). */
function headers(): { title: string; hidden: boolean }[] {
  const out: { title: string; hidden: boolean }[] = [];
  const walk = (node: unknown) => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== 'object') return;
    const n = node as { type: string; props: Record<string, unknown>; children: unknown };
    if (n.type === 'RNSScreenStackHeaderConfig') out.push({ title: String(n.props.title), hidden: Boolean(n.props.hidden) });
    walk(n.children);
  };
  walk(screen.toJSON());
  return out;
}

beforeEach(() => seedStoredTokens({ accessToken: 'access', refreshToken: 'refresh' }));

it('shows three tabs, with Home open', async () => {
  server(lockedMe());
  await renderRouter(APP_DIR, { initialUrl: '/' });
  expect(await tab('Home')).toBeSelected();
  expect(await tab('Look up')).not.toBeSelected();
  expect(await tab('Profile')).not.toBeSelected();
  expect(screen.getAllByRole('tab')).toHaveLength(3);
  // The open tab is marked with highlighter, and only that one.
  expect(screen.getAllByTestId('tab-bar-highlight')).toHaveLength(1);
  // No navigation header sits above the tabs (it would read "(tabs)", the folder's name).
  expect(headers().filter((h) => !h.hidden)).toEqual([]);
});

it('while locked, home is just the two of you: no "Look someone up" or "Profile" buttons', async () => {
  server(lockedMe());
  await renderRouter(APP_DIR, { initialUrl: '/' });
  expect(await screen.findByText('Alice & Bob')).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: 'Look someone up' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Profile' })).toBeNull();
  expect(screen.queryByText("Check someone's status")).toBeNull();
});

it('while single, the invite comes first, then a smaller card that opens Look up', async () => {
  server(me());
  await renderRouter(APP_DIR, { initialUrl: '/' });
  const invite = await screen.findByRole('button', { name: 'Lock in with someone' });
  const lookup = screen.getByRole('button', { name: 'Look someone up' });
  expect(screen.getByText("Check someone's status")).toBeOnTheScreen();
  // The invite is above the look-up card.
  const order = screen.getAllByRole('button').map((b) => b.props.accessibilityLabel);
  expect(order.indexOf('Lock in with someone')).toBeLessThan(order.indexOf('Look someone up'));
  expect(invite).toBeOnTheScreen();

  await fireEvent.press(lookup);
  await waitFor(() => expect(screen).toHavePathname('/lookup'));
  expect(await tab('Look up')).toBeSelected();
});

it('switches between the tabs', async () => {
  server(lockedMe());
  await renderRouter(APP_DIR, { initialUrl: '/' });
  await openTab('Look up');
  expect(await screen.findByText('Look someone up')).toBeOnTheScreen();
  expect(screen).toHavePathname('/lookup');
  expect(await tab('Look up')).toBeSelected();

  await openTab('Profile');
  expect(await screen.findByText('Alice Nguyen')).toBeOnTheScreen();
  expect(screen).toHavePathname('/profile');

  await openTab('Home');
  expect(await screen.findByText('Alice & Bob')).toBeOnTheScreen();
  expect(screen).toHavePathname('/');
});

it('screens opened from home cover the tabs', async () => {
  server(lockedMe());
  await renderRouter(APP_DIR, { initialUrl: '/' });
  await tab('Home');
  await fireEvent.press(await screen.findByRole('button', { name: 'Set your status' }));
  expect(await screen.findByText('What are you up to?')).toBeOnTheScreen();
  expect(screen.queryAllByRole('tab')).toHaveLength(0);
});

it('"See what others see" looks up your number even when the Look up tab is already open', async () => {
  server(me());
  await renderRouter(APP_DIR, { initialUrl: '/' });
  await openTab('Look up');
  expect(await screen.findByLabelText('Phone number')).toHaveDisplayValue('');

  await openTab('Profile');
  await fireEvent.press(await screen.findByRole('button', { name: 'See what others see' }));
  expect(await screen.findByText('This is what others see.')).toBeOnTheScreen();
  expect(screen).toHavePathname('/lookup');
  expect(screen.getByLabelText('Phone number')).toHaveDisplayValue('+14155550100');
});
