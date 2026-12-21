/**
 * Version 2 on the real routes, against a fake backend (versions/version2.md): the profile page with its
 * history, and deleting your account (in 30 days, cancel). Since Version 4 there is no "Remove now".
 */
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { fakeApi, me } from '../support/fake-api';
import { seedStoredTokens } from '../support/memory-storage';

const BOB = { id: 'b', first_name: 'Bob', last_name: 'Tran' };
const CAROL = { id: 'c', first_name: 'Carol', last_name: 'Le' };
const LOCK = { relationship_id: 'r9', locked_at: '2026-12-01T10:00:00Z', partner: BOB };
const DELETION = { requested_at: '2026-12-13T10:00:00Z', delete_after: '2027-01-12T10:00:00Z' };

function entry(id: string, partner: typeof BOB | null, endedBy: string | null, lockedAt: string, endedAt: string | null) {
  return { relationship_id: id, partner, locked_at: lockedAt, ended_at: endedAt, ended_by: endedBy };
}

/** Tap one of the tabs along the bottom (Home, Look up, Profile). */
async function openTab(name: string) {
  await fireEvent.press(await screen.findByRole('tab', { name }));
}

async function press(name: string) {
  await fireEvent.press(screen.getByRole('button', { name }));
}

async function openProfile() {
  await renderRouter('src/app', { initialUrl: '/' });
  await openTab('Profile');
}

beforeEach(() => seedStoredTokens({ accessToken: 'access', refreshToken: 'refresh' }));

describe('profile', () => {
  it('shows who I am, my status and my history, worded from my side', async () => {
    fakeApi({
      'GET /me': { status: 200, body: me({ lock: LOCK }) },
      'GET /lock/breakup-requests/current': { status: 200, body: { request: null } },
      'GET /me/history': {
        status: 200,
        body: {
          entries: [
            entry('r9', BOB, null, '2026-12-01T10:00:00Z', null),
            entry('r3', BOB, 'both', '2026-10-01T10:00:00Z', '2026-11-01T10:00:00Z'),
            entry('r2', CAROL, 'partner', '2026-06-01T10:00:00Z', '2026-06-02T10:00:00Z'),
            entry('r1', null, 'me', '2026-01-01T10:00:00Z', '2026-03-01T10:00:00Z'),
          ],
        },
      },
    });
    await openProfile();

    expect(await screen.findByText('Alice Nguyen')).toBeOnTheScreen();
    expect(screen.getByText('+14155550100')).toBeOnTheScreen();
    expect(screen.getByText(/^Joined /)).toBeOnTheScreen(); // when the account was made (Version 4)
    expect(screen.getByText(/^Locked with Bob since/)).toBeOnTheScreen();

    expect(await screen.findByText('Locked with Bob')).toBeOnTheScreen();
    expect(screen.getByText('You and Bob ended the lock together.')).toBeOnTheScreen();
    expect(screen.getByText('Carol ended the lock with you.')).toBeOnTheScreen();
    expect(screen.getByText('You ended the lock with a deleted account.')).toBeOnTheScreen();
    expect(screen.getByText(/· 31 days$/)).toBeOnTheScreen();
    expect(screen.getByText(/· 1 day$/)).toBeOnTheScreen();
  });

  it('single, with no history yet', async () => {
    fakeApi({
      'GET /me': { status: 200, body: me() },
      'GET /invites/current': { status: 200, body: { invite: null } },
      'GET /me/history': { status: 200, body: { entries: [] } },
    });
    await openProfile();
    expect(await screen.findByText('Single')).toBeOnTheScreen();
    expect(await screen.findByText('No locks yet.')).toBeOnTheScreen();
  });
});

describe('deleting the account', () => {
  it('in 30 days: warns about the lock, schedules, and shows the banner', async () => {
    let deletion: unknown = null;
    const server = fakeApi({
      'GET /me': () => ({ status: 200, body: me(deletion ? { deletion } : { lock: LOCK }) }),
      'GET /invites/current': { status: 200, body: { invite: null } },
      'GET /lock/breakup-requests/current': { status: 200, body: { request: null } },
      'GET /me/history': { status: 200, body: { entries: [] } },
      'POST /me/deletion': () => {
        deletion = DELETION;
        return { status: 200, body: DELETION };
      },
    });
    await openProfile();
    await screen.findByText('Alice Nguyen');
    await press('Delete account');

    expect(
      await screen.findByText('Deleting your account ends your lock with Bob. Bob will be told.'),
    ).toBeOnTheScreen();
    expect(server.calls('POST /me/deletion')).toHaveLength(0); // nothing happens until a choice is made

    await press('Delete in 30 days');
    expect(await screen.findByText(/Your account will be deleted on/)).toBeOnTheScreen();
    expect(screen).toHavePathname('/profile');
    expect(screen.queryByRole('button', { name: 'Delete account' })).toBeNull();
    expect(server.calls('POST /me/deletion')).toHaveLength(1);
  });

  it('cancel deletion from the banner on home', async () => {
    let deletion: unknown = DELETION;
    const server = fakeApi({
      'GET /me': () => ({ status: 200, body: me({ deletion }) }),
      'GET /invites/current': { status: 200, body: { invite: null } },
      'DELETE /me/deletion': () => {
        deletion = null;
        return { status: 204 };
      },
    });
    await renderRouter('src/app', { initialUrl: '/' });
    expect(await screen.findByText(/Your account will be deleted on/)).toBeOnTheScreen();

    await press('Cancel deletion');
    await waitFor(() => expect(screen.queryByText(/Your account will be deleted on/)).toBeNull());
    expect(screen.getByText("You're not locked to anyone yet.")).toBeOnTheScreen();
    expect(server.calls('DELETE /me/deletion')).toHaveLength(1);
  });

  it('there is no "Remove now": deleting always waits 30 days (Version 4)', async () => {
    const server = fakeApi({
      'GET /me': { status: 200, body: me() },
      'GET /invites/current': { status: 200, body: { invite: null } },
      'GET /me/history': { status: 200, body: { entries: [] } },
    });
    await openProfile();
    await screen.findByText('Alice Nguyen');
    await press('Delete account');
    await screen.findByText('Delete your account?');
    expect(screen.queryByText(/ends your lock/)).toBeNull(); // single: no lock warning

    expect(screen.getByRole('button', { name: 'Delete in 30 days' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Remove now' })).toBeNull();
    expect(screen.queryByText(/right away/)).toBeNull();
    expect(screen.getByText(/people who look you up see "Leaving Lock"/)).toBeOnTheScreen();
    expect(server.keys().filter((k) => k === 'DELETE /me')).toEqual([]);
  });

  it('"Keep my account" changes nothing', async () => {
    const server = fakeApi({
      'GET /me': { status: 200, body: me() },
      'GET /invites/current': { status: 200, body: { invite: null } },
      'GET /me/history': { status: 200, body: { entries: [] } },
    });
    await openProfile();
    await screen.findByText('Alice Nguyen');
    await press('Delete account');
    await screen.findByText('Delete your account?');
    await press('Keep my account');
    expect(await screen.findByText('Alice Nguyen')).toBeOnTheScreen();
    expect(server.keys().filter((k) => k.startsWith('POST /me/deletion') || k === 'DELETE /me')).toEqual([]);
  });
});
