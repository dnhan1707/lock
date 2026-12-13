/**
 * The Version 1 user flow (versions/version1.md) on the real routes, against a fake backend:
 * single home, invite + share + waiting, the invite screen (accept / decline / every "can't accept" case),
 * the locked home, and an invite link opened while logged out.
 */
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { Share } from 'react-native';

import { apiError, fakeApi, me, tokens } from '../support/fake-api';
import { seedStoredTokens } from '../support/memory-storage';

// Poll quickly in tests (the app asks every 3 s).
jest.mock('@/config', () => ({ ...jest.requireActual('@/config'), INVITE_POLL_MS: 50 }));

const ALICE = { id: 'a', first_name: 'Alice', last_name: 'Nguyen' };
const BOB = { id: 'b', first_name: 'Bob', last_name: 'Tran' };
const IN_A_DAY = new Date(Date.now() + 24 * 3600 * 1000 - 60_000).toISOString();

function lockWith(partner: typeof ALICE, lockedAt = new Date().toISOString()) {
  return { relationship_id: 'r1', locked_at: lockedAt, partner };
}

function myInvite(overrides: Record<string, unknown> = {}) {
  return {
    id: 'inv1',
    status: 'pending',
    expires_at: IN_A_DAY,
    created_at: new Date().toISOString(),
    resolved_at: null,
    responder: null,
    ...overrides,
  };
}

function inviteView(overrides: Record<string, unknown> = {}) {
  return { status: 'pending', sender: ALICE, expires_at: IN_A_DAY, can_accept: true, reason: null, ...overrides };
}

async function press(name: string) {
  await fireEvent.press(screen.getByRole('button', { name }));
}

async function openApp(initialUrl = '/') {
  await renderRouter('src/app', { initialUrl });
}

beforeEach(() => seedStoredTokens({ accessToken: 'access', refreshToken: 'refresh' }));

describe('single home (sender side)', () => {
  it('invites: shows the link, shares it, and waits', async () => {
    let current: unknown = null;
    const server = fakeApi({
      'GET /me': { status: 200, body: me() },
      'GET /invites/current': () => ({ status: 200, body: { invite: current } }),
      'POST /invites': () => {
        current = myInvite();
        return {
          status: 201,
          body: {
            id: 'inv1',
            token: 'tok123',
            link: 'projectlock://invite/tok123',
            status: 'pending',
            expires_at: IN_A_DAY,
            created_at: new Date().toISOString(),
          },
        };
      },
    });
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction', activityType: undefined });

    await openApp();
    expect(await screen.findByText("You're not locked to anyone yet.")).toBeOnTheScreen();
    await press('Lock in with someone');

    expect(await screen.findByText('Waiting for someone to accept')).toBeOnTheScreen();
    expect(screen.getByTestId('invite-link')).toHaveTextContent('projectlock://invite/tok123');
    expect(screen.getByText(/23h 5\dm left/)).toBeOnTheScreen();
    await press('Share link');
    expect(share).toHaveBeenCalledWith({ message: 'Lock in with me on Lock: projectlock://invite/tok123' });
    expect(server.calls('POST /invites')).toHaveLength(1);
  });

  it('polls while waiting and switches to the Locked screen when accepted', async () => {
    let accepted = false;
    const server = fakeApi({
      'GET /me': () => ({ status: 200, body: me({ lock: accepted ? lockWith(BOB) : null }) }),
      'GET /invites/current': () => ({
        status: 200,
        body: { invite: myInvite(accepted ? { status: 'accepted', responder: BOB } : {}) },
      }),
    });

    await openApp();
    expect(await screen.findByText('Waiting for someone to accept')).toBeOnTheScreen();
    // The link was created in an earlier session, so it cannot be shown again.
    expect(screen.getByRole('button', { name: 'Get a new link' })).toBeOnTheScreen();

    accepted = true; // Bob accepts on his phone
    expect(await screen.findByText('Alice & Bob')).toBeOnTheScreen();
    expect(screen.getByText('Locked today')).toBeOnTheScreen();
    expect(server.calls('GET /invites/current').length).toBeGreaterThan(1);
  });

  it('stops polling once the invite is answered', async () => {
    const server = fakeApi({
      'GET /me': { status: 200, body: me() },
      'GET /invites/current': { status: 200, body: { invite: myInvite({ status: 'declined', responder: BOB }) } },
    });
    await openApp();
    await screen.findByText('Bob declined your invite. You can send a new one.');
    const calls = server.calls('GET /invites/current').length;
    // renderRouter runs on Jest's fake clock: move it forward by many poll intervals.
    await act(() => jest.advanceTimersByTimeAsync(500));
    expect(server.calls('GET /invites/current')).toHaveLength(calls);
  });

  it('tells the sender the invite expired', async () => {
    fakeApi({
      'GET /me': { status: 200, body: me() },
      'GET /invites/current': { status: 200, body: { invite: myInvite({ status: 'expired' }) } },
    });
    await openApp();
    expect(await screen.findByText('Your invite expired. You can send a new one.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Lock in with someone' })).toBeOnTheScreen();
  });

  it('cancels the invite', async () => {
    let current: unknown = myInvite();
    const server = fakeApi({
      'GET /me': { status: 200, body: me() },
      'GET /invites/current': () => ({ status: 200, body: { invite: current } }),
      'POST /invites/current/cancel': () => {
        current = myInvite({ status: 'cancelled' });
        return { status: 200, body: current };
      },
    });
    await openApp();
    await screen.findByText('Waiting for someone to accept');
    await press('Cancel invite');
    expect(await screen.findByRole('button', { name: 'Lock in with someone' })).toBeOnTheScreen();
    expect(server.calls('POST /invites/current/cancel')).toHaveLength(1);
  });

  it('shows the server error if creating fails', async () => {
    fakeApi({
      'GET /me': { status: 200, body: me() },
      'GET /invites/current': { status: 200, body: { invite: null } },
      'POST /invites': apiError(409, 'ALREADY_LOCKED', "You're already locked with Bob."),
    });
    await openApp();
    await screen.findByRole('button', { name: 'Lock in with someone' });
    await press('Lock in with someone');
    expect(await screen.findByText("You're already locked with Bob.")).toBeOnTheScreen();
  });
});

describe('invite screen (receiver side)', () => {
  function receiverServer(extra: Parameters<typeof fakeApi>[0] = {}) {
    let locked = false;
    const server = fakeApi({
      'GET /me': () => ({ status: 200, body: me({ ...BOB, lock: locked ? lockWith(ALICE) : null }) }),
      'GET /invites/current': { status: 200, body: { invite: null } },
      'GET /invites/tok': { status: 200, body: inviteView() },
      'POST /invites/tok/accept': () => {
        locked = true;
        return { status: 200, body: lockWith(ALICE) };
      },
      ...extra,
    });
    return server;
  }

  it('accepts after confirming, then shows the Locked screen', async () => {
    const server = receiverServer();
    await openApp('/invite/tok');

    expect(await screen.findByText('Alice Nguyen wants to lock in with you.')).toBeOnTheScreen();
    await press('Accept');
    expect(screen.getByText(/Locking is permanent/)).toBeOnTheScreen();
    expect(server.calls('POST /invites/tok/accept')).toHaveLength(0); // nothing happens before confirming

    await press('Yes, lock in');
    expect(await screen.findByText('Bob & Alice')).toBeOnTheScreen();
    expect(screen).toHavePathname('/');
    expect(server.calls('POST /invites/tok/accept')).toHaveLength(1);
  });

  it('"Go back" from the confirmation does not accept', async () => {
    const server = receiverServer();
    await openApp('/invite/tok');
    await screen.findByText('Alice Nguyen wants to lock in with you.');
    await press('Accept');
    await press('Go back');
    expect(screen.getByRole('button', { name: 'Accept' })).toBeOnTheScreen();
    expect(server.calls('POST /invites/tok/accept')).toHaveLength(0);
  });

  it('declines', async () => {
    const server = receiverServer({ 'POST /invites/tok/decline': { status: 200, body: { status: 'declined' } } });
    await openApp('/invite/tok');
    await screen.findByText('Alice Nguyen wants to lock in with you.');
    await press('Decline');
    expect(await screen.findByText("You declined Alice's invite.")).toBeOnTheScreen();
    expect(server.calls('POST /invites/tok/decline')).toHaveLength(1);
    await press('Go home');
    expect(await screen.findByText("You're not locked to anyone yet.")).toBeOnTheScreen();
  });

  it.each([
    ['own_invite', 'This is your invite. Send it to the person you want to lock in with.'],
    ['you_are_locked', "You're already locked."],
    ['expired', 'This invite has expired. Ask Alice to send a new one.'],
    ['closed', 'This invite is no longer valid.'],
    ['sender_is_locked', 'This invite is no longer available.'],
  ])('cannot accept: %s', async (reason, message) => {
    receiverServer({ 'GET /invites/tok': { status: 200, body: inviteView({ can_accept: false, reason }) } });
    await openApp('/invite/tok');
    expect(await screen.findByText(message)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull();
  });

  it('an unknown link says so', async () => {
    receiverServer({ 'GET /invites/tok': apiError(404, 'INVITE_NOT_FOUND') });
    await openApp('/invite/tok');
    expect(await screen.findByText('This invite link is not valid.')).toBeOnTheScreen();
  });

  it('accept losing a race: shows who you are already locked with, then the Locked screen', async () => {
    // version1.md: both tap Accept on each other's links at the same moment. Alice's accept won.
    let aliceAccepted = false;
    receiverServer({
      'GET /me': () => ({ status: 200, body: me({ ...BOB, lock: aliceAccepted ? lockWith(ALICE) : null }) }),
      'POST /invites/tok/accept': () => {
        aliceAccepted = true;
        return apiError(409, 'ALREADY_LOCKED', "You're already locked with Alice.", { partner: ALICE });
      },
    });
    await openApp('/invite/tok');
    await screen.findByText('Alice Nguyen wants to lock in with you.');
    await press('Accept');
    await press('Yes, lock in');
    expect(await screen.findByText("You're already locked with Alice.")).toBeOnTheScreen();
    await press('See your lock');
    expect(await screen.findByText('Bob & Alice')).toBeOnTheScreen();
  });

  it("opening their link after you're already locked with them names them (version1.md)", async () => {
    // B accepted A's invite; later A (here: Bob) opens the link B (here: Alice) had sent.
    receiverServer({
      'GET /me': { status: 200, body: me({ ...BOB, lock: lockWith(ALICE) }) },
      'GET /invites/tok': { status: 200, body: inviteView({ can_accept: false, reason: 'you_are_locked' }) },
    });
    await openApp('/invite/tok');
    expect(await screen.findByText("You're already locked with Alice.")).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull();
    await press('See your lock');
    expect(await screen.findByText('Bob & Alice')).toBeOnTheScreen();
  });

  it('accept failing because the invite just closed: shows the fresh state', async () => {
    let closed = false;
    receiverServer({
      'GET /invites/tok': () => ({
        status: 200,
        body: closed ? inviteView({ can_accept: false, reason: 'closed', status: 'cancelled' }) : inviteView(),
      }),
      'POST /invites/tok/accept': () => {
        closed = true;
        return apiError(409, 'INVITE_CLOSED', 'This invite is no longer valid.');
      },
    });
    await openApp('/invite/tok');
    await screen.findByText('Alice Nguyen wants to lock in with you.');
    await press('Accept');
    await press('Yes, lock in');
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Yes, lock in' })).toBeNull());
    expect(screen.getAllByText('This invite is no longer valid.').length).toBeGreaterThan(0);
  });
});

describe('invite link opened while logged out', () => {
  it('remembers the invite through sign in, then shows it', async () => {
    seedStoredTokens(null);
    fakeApi({
      'POST /auth/login': { status: 200, body: tokens() },
      'GET /me': { status: 200, body: me({ ...BOB }) },
      'GET /invites/current': { status: 200, body: { invite: null } },
      'GET /invites/tok': { status: 200, body: inviteView() },
    });

    await openApp('/invite/tok');
    expect(await screen.findByText(/Someone invited you to lock in/)).toBeOnTheScreen();
    expect(screen).toHavePathname('/welcome');

    await press('I already have an account');
    await fireEvent.changeText(screen.getByLabelText('Phone number'), '4155550101');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'correct horse');
    await press('Sign in');

    expect(await screen.findByText('Alice Nguyen wants to lock in with you.')).toBeOnTheScreen();
    expect(screen).toHavePathname('/invite/tok');
  });
});

describe('locked home', () => {
  it('shows both names and how long, and the dev unlock returns to single', async () => {
    let locked = true;
    const server = fakeApi({
      'GET /me': () => ({
        status: 200,
        body: me({ lock: locked ? lockWith(BOB, new Date(Date.now() - 12 * 86_400_000).toISOString()) : null }),
      }),
      'GET /invites/current': { status: 200, body: { invite: null } },
      'POST /dev/unlock': () => {
        locked = false;
        return { status: 204 };
      },
    });

    await openApp();
    expect(await screen.findByText('Alice & Bob')).toBeOnTheScreen();
    expect(screen.getByText('Locked for 12 days')).toBeOnTheScreen();
    await press('Unlock (dev)');
    expect(await screen.findByText("You're not locked to anyone yet.")).toBeOnTheScreen();
    expect(server.calls('POST /dev/unlock')).toHaveLength(1);
  });
});
