/**
 * Version 2 on the real routes, against a fake backend (versions/version2.md): ending a lock alone,
 * ending it together (both sides), and the one-time "Alice ended your lock." message.
 */
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { Share } from 'react-native';

import { apiError, fakeApi, me, tokens } from '../support/fake-api';
import { seedStoredTokens } from '../support/memory-storage';

// Poll quickly in tests (the app asks every 3 s).
jest.mock('@/config', () => ({ ...jest.requireActual('@/config'), INVITE_POLL_MS: 50 }));

const ALICE = { id: 'a', first_name: 'Alice', last_name: 'Nguyen' };
const BOB = { id: 'b', first_name: 'Bob', last_name: 'Tran' };
const IN_A_DAY = new Date(Date.now() + 24 * 3600 * 1000 - 60_000).toISOString();
const LOCK = { relationship_id: 'r1', locked_at: new Date().toISOString(), partner: BOB };

function ended(endedBy: 'me' | 'partner' | 'both', partner: typeof BOB | null = BOB) {
  return {
    relationship_id: 'r1',
    partner,
    locked_at: LOCK.locked_at,
    ended_at: new Date().toISOString(),
    ended_by: endedBy,
  };
}

function myRequest(overrides: Record<string, unknown> = {}) {
  return {
    id: 'br1',
    status: 'pending',
    created_by_me: true,
    expires_at: IN_A_DAY,
    created_at: new Date().toISOString(),
    resolved_at: null,
    ...overrides,
  };
}

function breakupView(overrides: Record<string, unknown> = {}) {
  return { status: 'pending', sender: ALICE, expires_at: IN_A_DAY, can_agree: true, reason: null, ...overrides };
}

async function press(name: string) {
  await fireEvent.press(screen.getByRole('button', { name }));
}

async function openApp(initialUrl = '/') {
  await renderRouter('src/app', { initialUrl });
}

beforeEach(() => seedStoredTokens({ accessToken: 'access', refreshToken: 'refresh' }));

describe('ending alone', () => {
  it('asks to confirm, then ends the lock and shows the Single screen', async () => {
    let locked = true;
    const server = fakeApi({
      'GET /me': () => ({ status: 200, body: me({ lock: locked ? LOCK : null }) }),
      'GET /invites/current': { status: 200, body: { invite: null } },
      'GET /lock/breakup-requests/current': { status: 200, body: { request: null } },
      'POST /lock/end': () => {
        locked = false;
        return { status: 200, body: ended('me') };
      },
    });

    await openApp();
    await screen.findByText('Alice & Bob');
    await press('End lock');
    expect(screen.getByText('End your lock with Bob?')).toBeOnTheScreen();
    expect(server.calls('POST /lock/end')).toHaveLength(0); // nothing happens before confirming

    await press('End lock');
    expect(await screen.findByText("You're not locked to anyone yet.")).toBeOnTheScreen();
    expect(server.calls('POST /lock/end')).toHaveLength(1);
  });

  it('"Cancel" keeps the lock', async () => {
    const server = fakeApi({
      'GET /me': { status: 200, body: me({ lock: LOCK }) },
      'GET /lock/breakup-requests/current': { status: 200, body: { request: null } },
    });
    await openApp();
    await screen.findByText('Alice & Bob');
    await press('End lock');
    await press('Cancel');
    expect(screen.getByRole('button', { name: 'End lock together' })).toBeOnTheScreen();
    expect(server.calls('POST /lock/end')).toHaveLength(0);
  });
});

describe('the other person is told once', () => {
  it('while looking at the Locked screen, within seconds', async () => {
    let bobEndedIt = false;
    let seen = false;
    const server = fakeApi({
      'GET /me': () => ({
        status: 200,
        body: me(bobEndedIt ? { lock: null, lock_ended_notice: seen ? null : ended('partner') } : { lock: LOCK }),
      }),
      'GET /invites/current': { status: 200, body: { invite: null } },
      'GET /lock/breakup-requests/current': { status: 200, body: { request: null } },
      'POST /me/lock-ended-notice/dismiss': () => {
        seen = true; // the server no longer returns the notice
        return { status: 204 };
      },
    });

    await openApp();
    await screen.findByText('Alice & Bob');
    bobEndedIt = true; // Bob ends it on his phone
    expect(await screen.findByText('Bob ended your lock.')).toBeOnTheScreen();

    await press('OK');
    expect(await screen.findByText("You're not locked to anyone yet.")).toBeOnTheScreen();
    expect(server.calls('POST /me/lock-ended-notice/dismiss')[0].body).toEqual({ relationship_id: 'r1' });
  });

  it.each([
    [ended('partner'), 'Bob ended your lock.'],
    [ended('both'), 'You and Bob ended your lock together.'],
    [ended('partner', null), 'A deleted account ended your lock.'],
  ])('on opening the app: %#', async (notice, message) => {
    fakeApi({
      'GET /me': { status: 200, body: me({ lock_ended_notice: notice }) },
      'GET /invites/current': { status: 200, body: { invite: null } },
    });
    await openApp();
    expect(await screen.findByText(message)).toBeOnTheScreen();
  });
});

describe('ending together: the person asking', () => {
  it('creates a link, shares it, waits, and sees the lock end when the partner agrees', async () => {
    let request: unknown = null;
    let agreed = false;
    fakeApi({
      'GET /me': () => ({
        status: 200,
        body: me(agreed ? { lock: null, lock_ended_notice: ended('both') } : { lock: LOCK }),
      }),
      'GET /invites/current': { status: 200, body: { invite: null } },
      'GET /lock/breakup-requests/current': () => ({ status: 200, body: { request } }),
      'POST /lock/breakup-requests': () => {
        request = myRequest();
        return {
          status: 201,
          body: {
            id: 'br1',
            token: 'btok',
            link: 'projectlock://breakup/btok',
            status: 'pending',
            expires_at: IN_A_DAY,
            created_at: new Date().toISOString(),
          },
        };
      },
    });
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction', activityType: undefined });

    await openApp();
    await screen.findByText('Alice & Bob');
    await press('End lock together');

    expect(await screen.findByText('Waiting for Bob to agree')).toBeOnTheScreen();
    expect(screen.getByTestId('breakup-link')).toHaveTextContent('projectlock://breakup/btok');
    await press('Share link');
    expect(share).toHaveBeenCalledWith({ message: "Let's end our lock together: projectlock://breakup/btok" });

    agreed = true; // Bob agrees on his phone
    expect(await screen.findByText('You and Bob ended your lock together.')).toBeOnTheScreen();
  });

  it('sees when the partner said no, and can still end it alone', async () => {
    fakeApi({
      'GET /me': { status: 200, body: me({ lock: LOCK }) },
      'GET /lock/breakup-requests/current': {
        status: 200,
        body: { request: myRequest({ status: 'declined', resolved_at: new Date().toISOString() }) },
      },
    });
    await openApp();
    expect(await screen.findByText("Bob didn't agree to end the lock together.")).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'End lock' })).toBeOnTheScreen();
  });

  it('cancels the request', async () => {
    let request: unknown = myRequest();
    const server = fakeApi({
      'GET /me': { status: 200, body: me({ lock: LOCK }) },
      'GET /lock/breakup-requests/current': () => ({ status: 200, body: { request } }),
      'POST /lock/breakup-requests/current/cancel': () => {
        request = myRequest({ status: 'cancelled' });
        return { status: 200, body: request };
      },
    });
    await openApp();
    await screen.findByText('Waiting for Bob to agree');
    await press('Cancel request');
    expect(await screen.findByRole('button', { name: 'End lock together' })).toBeOnTheScreen();
    expect(server.calls('POST /lock/breakup-requests/current/cancel')).toHaveLength(1);
  });

  it("the partner's open request is mentioned on the Locked screen", async () => {
    fakeApi({
      'GET /me': { status: 200, body: me({ lock: LOCK }) },
      'GET /lock/breakup-requests/current': { status: 200, body: { request: myRequest({ created_by_me: false }) } },
    });
    await openApp();
    expect(
      await screen.findByText('Bob asked to end your lock together. Open the link they sent you.'),
    ).toBeOnTheScreen();
  });

  it('stops checking once the request is answered', async () => {
    const server = fakeApi({
      'GET /me': { status: 200, body: me({ lock: LOCK }) },
      'GET /lock/breakup-requests/current': { status: 200, body: { request: myRequest({ status: 'declined' }) } },
    });
    await openApp();
    await screen.findByText("Bob didn't agree to end the lock together.");
    const calls = server.calls('GET /lock/breakup-requests/current').length;
    await act(() => jest.advanceTimersByTimeAsync(500));
    expect(server.calls('GET /lock/breakup-requests/current')).toHaveLength(calls);
  });
});

describe('ending together: the partner who opens the link', () => {
  function partnerServer(extra: Parameters<typeof fakeApi>[0] = {}) {
    let locked = true;
    return fakeApi({
      'GET /me': () => ({ status: 200, body: me({ ...BOB, lock: locked ? { ...LOCK, partner: ALICE } : null }) }),
      'GET /invites/current': { status: 200, body: { invite: null } },
      'GET /lock/breakup-requests/current': { status: 200, body: { request: null } },
      'GET /breakups/btok': { status: 200, body: breakupView() },
      'POST /breakups/btok/agree': () => {
        locked = false;
        return { status: 200, body: ended('both', ALICE) };
      },
      ...extra,
    });
  }

  it('agrees after confirming', async () => {
    const server = partnerServer();
    await openApp('/breakup/btok');
    expect(await screen.findByText('Alice wants to end your lock together.')).toBeOnTheScreen();
    await press('Agree');
    expect(screen.getByText(/This ends your lock with Alice/)).toBeOnTheScreen();
    expect(server.calls('POST /breakups/btok/agree')).toHaveLength(0);

    await press('Yes, end it');
    expect(await screen.findByText('You and Alice ended your lock together.')).toBeOnTheScreen();
    await press('Go home');
    expect(await screen.findByText("You're not locked to anyone yet.")).toBeOnTheScreen();
  });

  it('says no', async () => {
    const server = partnerServer({ 'POST /breakups/btok/decline': { status: 200, body: { status: 'declined' } } });
    await openApp('/breakup/btok');
    await screen.findByText('Alice wants to end your lock together.');
    await press('Not now');
    expect(await screen.findByText('You said no. Your lock with Alice continues.')).toBeOnTheScreen();
    expect(server.calls('POST /breakups/btok/decline')).toHaveLength(1);
  });

  it.each([
    ['own_link', 'This is your link. Send it to your partner.'],
    ['not_for_you', "This link isn't for you."],
    ['lock_ended', 'This lock has already ended.'],
    ['expired', 'This link has expired.'],
    ['closed', 'This link is no longer valid.'],
  ])('cannot agree: %s', async (reason, message) => {
    partnerServer({ 'GET /breakups/btok': { status: 200, body: breakupView({ can_agree: false, reason }) } });
    await openApp('/breakup/btok');
    expect(await screen.findByText(message)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Agree' })).toBeNull();
  });

  it('an unknown link says so', async () => {
    partnerServer({ 'GET /breakups/btok': apiError(404, 'BREAKUP_LINK_NOT_FOUND') });
    await openApp('/breakup/btok');
    expect(await screen.findByText('This link is not valid.')).toBeOnTheScreen();
  });

  it('agreeing just after the lock ended shows the error', async () => {
    partnerServer({ 'POST /breakups/btok/agree': apiError(409, 'LOCK_ALREADY_ENDED', 'This lock has already ended.') });
    await openApp('/breakup/btok');
    await screen.findByText('Alice wants to end your lock together.');
    await press('Agree');
    await press('Yes, end it');
    expect(await screen.findByText('This lock has already ended.')).toBeOnTheScreen();
  });

  it('logged out: remembers the link through sign in, then shows it', async () => {
    seedStoredTokens(null);
    partnerServer({ 'POST /auth/login': { status: 200, body: tokens() } });

    await openApp('/breakup/btok');
    expect(await screen.findByText("Sign in to answer your partner's request.")).toBeOnTheScreen();
    await press('I already have an account');
    await fireEvent.changeText(screen.getByLabelText('Phone number'), '4155550101');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'correct horse');
    await press('Sign in');

    expect(await screen.findByText('Alice wants to end your lock together.')).toBeOnTheScreen();
    expect(screen).toHavePathname('/breakup/btok');
  });
});
