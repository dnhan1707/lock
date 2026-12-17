/** Version 5 "Together": Right now, Our list, wishlists (versions/version5.md). */
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { fakeApi, me, type Route } from '../support/fake-api';
import { PICKED, picker } from '../support/fake-photos';
import { seedStoredTokens } from '../support/memory-storage';

const APP_DIR = 'src/app';
const BOB = { id: 'b', first_name: 'Bob', last_name: 'Tran', photo_url: null };
const JUST_NOW = () => new Date(Date.now() - 5 * 60_000).toISOString();

function lockedMe(lock: Record<string, unknown> = {}) {
  return me({
    lock: { relationship_id: 'r', locked_at: '2026-12-01T10:00:00Z', partner: BOB, my_mood: null, partner_mood: null, ...lock },
  });
}

async function press(name: string) {
  await fireEvent.press(await screen.findByRole('button', { name }));
}

beforeEach(() => seedStoredTokens({ accessToken: 'access', refreshToken: 'refresh' }));

// --- Right now -----------------------------------------------------------------------------------

describe('Right now', () => {
  function home(routes: Record<string, Route> = {}) {
    return fakeApi({
      'GET /lock/breakup-requests/current': { status: 200, body: { request: null } },
      ...routes,
    });
  }

  it("shows my partner's status with the note", async () => {
    home({
      'GET /me': {
        status: 200,
        body: lockedMe({ partner_mood: { mood: 'gaming', note: 'finally beat level 7', set_at: JUST_NOW() } }),
      },
    });
    await renderRouter(APP_DIR, { initialUrl: '/' });
    expect(await screen.findByText('Bob · Gaming')).toBeOnTheScreen();
    expect(screen.getByText('“finally beat level 7”')).toBeOnTheScreen();
    expect(screen.getByText('5 min ago')).toBeOnTheScreen();
    expect(screen.getByText('Set yours')).toBeOnTheScreen();
  });

  it("says so when my partner hasn't shared", async () => {
    home({ 'GET /me': { status: 200, body: lockedMe() } });
    await renderRouter(APP_DIR, { initialUrl: '/' });
    expect(await screen.findByText("Bob hasn't shared lately.")).toBeOnTheScreen();
  });

  it('sets my status with a note, in one tap', async () => {
    let mine: unknown = null;
    const server = home({
      'GET /me': () => ({ status: 200, body: lockedMe({ my_mood: mine }) }),
      'PUT /lock/mood': (req) => {
        const body = req.body as { mood: string; note: string | null };
        mine = { ...body, set_at: new Date().toISOString() };
        return { status: 200, body: mine };
      },
    });
    await renderRouter(APP_DIR, { initialUrl: '/' });
    await press('Set your status');
    expect(await screen.findByText('What are you up to?')).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText('Add a note (optional)'), '  oat latte ');
    await press('Coffee');

    expect(await screen.findByText('You · Coffee')).toBeOnTheScreen();
    expect(server.calls('PUT /lock/mood')[0].body).toEqual({ mood: 'coffee', note: 'oat latte' });
  });

  it('an empty note is sent as none', async () => {
    const server = home({
      'GET /me': { status: 200, body: lockedMe() },
      'PUT /lock/mood': { status: 200, body: { mood: 'need_a_hug', note: null, set_at: new Date().toISOString() } },
    });
    await renderRouter(APP_DIR, { initialUrl: '/mood' });
    await press('Need a hug');
    await waitFor(() => expect(server.calls('PUT /lock/mood')).toHaveLength(1));
    expect(server.calls('PUT /lock/mood')[0].body).toEqual({ mood: 'need_a_hug', note: null });
  });

  it('clears my status from home', async () => {
    let mine: unknown = { mood: 'sleeping', note: null, set_at: JUST_NOW() };
    const server = home({
      'GET /me': () => ({ status: 200, body: lockedMe({ my_mood: mine }) }),
      'DELETE /lock/mood': () => {
        mine = null;
        return { status: 204 };
      },
    });
    await renderRouter(APP_DIR, { initialUrl: '/' });
    expect(await screen.findByText('You · Sleeping')).toBeOnTheScreen();
    await press('Clear your status');
    expect(await screen.findByText('Set yours')).toBeOnTheScreen();
    expect(server.calls('DELETE /lock/mood')).toHaveLength(1);
  });

  it('the home has the two doors', async () => {
    home({ 'GET /me': { status: 200, body: lockedMe() } });
    await renderRouter(APP_DIR, { initialUrl: '/' });
    expect(await screen.findByRole('button', { name: 'Wishlists' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Our list' })).toBeOnTheScreen();
  });
});

// --- Our list ------------------------------------------------------------------------------------

describe('Our list', () => {
  type Plan = { id: string; title: string; kind: string; added_by: string | null; created_at: string; done_at: string | null; done_by: string | null };

  function listServer(start: Plan[] = []) {
    let plans = [...start];
    let next = 1;
    return fakeApi({
      'GET /me': { status: 200, body: lockedMe() },
      'GET /lock/plans': () => ({ status: 200, body: { plans: [...plans.filter((p) => !p.done_at), ...plans.filter((p) => p.done_at)] } }),
      'POST /lock/plans': (req) => {
        const body = req.body as { title: string; kind: string };
        const plan: Plan = { id: `p${next++}`, ...body, added_by: 'me', created_at: new Date().toISOString(), done_at: null, done_by: null };
        plans = [plan, ...plans];
        return { status: 201, body: plan };
      },
      'PATCH /lock/plans/p1': (req) => {
        const body = req.body as { done?: boolean; title?: string };
        plans = plans.map((p) =>
          p.id !== 'p1'
            ? p
            : {
                ...p,
                ...(body.title ? { title: body.title } : {}),
                ...(body.done === true ? { done_at: new Date().toISOString(), done_by: 'me' } : {}),
                ...(body.done === false ? { done_at: null, done_by: null } : {}),
              },
        );
        return { status: 200, body: plans.find((p) => p.id === 'p1') };
      },
      'DELETE /lock/plans/p1': () => {
        plans = plans.filter((p) => p.id !== 'p1');
        return { status: 204 };
      },
    });
  }

  const picnic: Plan = { id: 'p1', title: 'Picnic', kind: 'outdoors', added_by: 'partner', created_at: '2026-12-10T10:00:00Z', done_at: null, done_by: null };

  it('starts empty, then adds a plan with a kind', async () => {
    const server = listServer();
    await renderRouter(APP_DIR, { initialUrl: '/our-list' });
    expect(await screen.findByText("Nothing yet. What's the first thing you want to do together?")).toBeOnTheScreen();

    await fireEvent.changeText(screen.getByLabelText('Add a plan'), ' Sushi night ');
    await press('Food');
    await press('Add to our list');
    expect(await screen.findByText('🍽️ Sushi night')).toBeOnTheScreen();
    expect(screen.getByText('Added by you')).toBeOnTheScreen();
    expect(server.calls('POST /lock/plans')[0].body).toEqual({ title: 'Sushi night', kind: 'food' });
    expect(screen.getByLabelText('Add a plan').props.value).toBe(''); // ready for the next one
  });

  it('shows who added it, ticks it off, and brings it back', async () => {
    const server = listServer([picnic]);
    await renderRouter(APP_DIR, { initialUrl: '/our-list' });
    expect(await screen.findByText('Added by Bob')).toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('Tick off Picnic'));
    expect(await screen.findByText('Done together 🎉')).toBeOnTheScreen();
    expect(screen.getByText(/ticked off by you/)).toBeOnTheScreen();
    expect(server.calls('PATCH /lock/plans/p1')[0].body).toEqual({ done: true });

    await fireEvent.press(screen.getByLabelText('Bring back Picnic'));
    await waitFor(() => expect(screen.queryByText('Done together 🎉')).toBeNull());
    expect(server.calls('PATCH /lock/plans/p1')[1].body).toEqual({ done: false });
  });

  it('renames and deletes a plan', async () => {
    const server = listServer([picnic]);
    await renderRouter(APP_DIR, { initialUrl: '/our-list' });
    await fireEvent.press(await screen.findByLabelText('Edit Picnic'));
    await fireEvent.changeText(screen.getByLabelText('Plan'), 'Picnic at the lake');
    await press('Save');
    expect(await screen.findByText('🏞️ Picnic at the lake')).toBeOnTheScreen();
    expect(server.calls('PATCH /lock/plans/p1')[0].body).toEqual({ title: 'Picnic at the lake' });

    await press('Delete Picnic at the lake');
    expect(await screen.findByText("Nothing yet. What's the first thing you want to do together?")).toBeOnTheScreen();
  });
});

// --- Wishlists -----------------------------------------------------------------------------------

describe('Wishlists', () => {
  function wish(overrides: Record<string, unknown> = {}) {
    return {
      id: 'w1',
      title: 'Lego flowers',
      link: 'https://shop.example/lego',
      price: '$25',
      note: 'the orchid one',
      starred: true,
      photo_url: null,
      received_at: null,
      created_at: '2026-12-10T10:00:00Z',
      ...overrides,
    };
  }

  it("partner's list: I'll get this, and undo", async () => {
    let claimed = false;
    const server = fakeApi({
      'GET /me': { status: 200, body: lockedMe() },
      'GET /lock/partner-wishlist': () => ({ status: 200, body: { wishes: [{ ...wish(), claimed_by_me: claimed }] } }),
      'PUT /lock/partner-wishlist/w1/claim': () => {
        claimed = true;
        return { status: 204 };
      },
      'DELETE /lock/partner-wishlist/w1/claim': () => {
        claimed = false;
        return { status: 204 };
      },
    });
    await renderRouter(APP_DIR, { initialUrl: '/wishlist' });
    expect(await screen.findByText('⭐ Lego flowers')).toBeOnTheScreen();
    expect(screen.getByText('$25')).toBeOnTheScreen();
    expect(screen.getByText('the orchid one')).toBeOnTheScreen();
    expect(screen.getByText(/Bob will never see it/)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Open link ↗' })).toBeOnTheScreen();

    await press("I'll get this 🎁");
    expect(await screen.findByText("💝 You're getting this")).toBeOnTheScreen();
    expect(server.calls('PUT /lock/partner-wishlist/w1/claim')).toHaveLength(1);
    await press('Undo');
    expect(await screen.findByRole('button', { name: "I'll get this 🎁" })).toBeOnTheScreen();
    expect(server.calls('DELETE /lock/partner-wishlist/w1/claim')).toHaveLength(1);
  });

  it('my list: add a wish with a photo', async () => {
    let wishes: unknown[] = [];
    const server = fakeApi({
      'GET /me': { status: 200, body: lockedMe() },
      'GET /lock/partner-wishlist': { status: 200, body: { wishes: [] } },
      'GET /wishlist': () => ({ status: 200, body: { wishes } }),
      'POST /wishlist': (req) => {
        const created = wish({ ...(req.body as object), id: 'w9' });
        wishes = [created];
        return { status: 201, body: created };
      },
      'PUT /wishlist/w9/photo': { status: 200, body: wish({ id: 'w9', photo_url: '/photos/x.jpg?expires=1&sig=s' }) },
    });
    await renderRouter(APP_DIR, { initialUrl: '/wishlist' });
    expect(await screen.findByText("Bob hasn't added any wishes yet. Maybe drop a hint? 😉")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('tab', { name: 'Mine' }));
    await press('Add a wish ✨');

    await fireEvent.changeText(await screen.findByLabelText('What do you wish for?'), 'Plant');
    await fireEvent.changeText(screen.getByLabelText('Price (optional)'), ' $15 ');
    await press('Add a photo');
    expect(await screen.findByText('📸 Photo ready, it will be added when you save.')).toBeOnTheScreen();
    await press('Add wish');

    expect(await screen.findByText('Plant')).toBeOnTheScreen();
    expect(server.calls('POST /wishlist')[0].body).toEqual({ title: 'Plant', link: null, price: '$15', note: null, starred: false });
    expect(server.calls('PUT /wishlist/w9/photo')[0].raw).toBe(PICKED.data);
  });

  it('closing the photo picker adds no photo', async () => {
    picker.next = 'cancel';
    const server = fakeApi({
      'GET /me': { status: 200, body: lockedMe() },
      'GET /wishlist': { status: 200, body: { wishes: [] } },
      'POST /wishlist': { status: 201, body: wish({ id: 'w9' }) },
    });
    await renderRouter(APP_DIR, { initialUrl: '/wish-edit' });
    await fireEvent.changeText(await screen.findByLabelText('What do you wish for?'), 'Plant');
    await press('Add a photo');
    await press('Add wish');
    await waitFor(() => expect(server.calls('POST /wishlist')).toHaveLength(1));
    expect(server.keys().filter((k) => k.endsWith('/photo'))).toEqual([]);
  });

  it('my list: got it, edit and delete', async () => {
    let current: Record<string, unknown> = wish({ starred: false });
    let gone = false;
    const server = fakeApi({
      'GET /me': { status: 200, body: lockedMe() },
      'GET /lock/partner-wishlist': { status: 200, body: { wishes: [] } },
      'GET /wishlist': () => ({ status: 200, body: { wishes: gone ? [] : [current] } }),
      'PATCH /wishlist/w1': (req) => {
        const body = req.body as Record<string, unknown>;
        current = { ...current, ...body, received_at: body.received ? new Date().toISOString() : current.received_at };
        return { status: 200, body: current };
      },
      'DELETE /wishlist/w1': () => {
        gone = true;
        return { status: 204 };
      },
    });
    await renderRouter(APP_DIR, { initialUrl: '/wishlist' });
    await fireEvent.press(await screen.findByRole('tab', { name: 'Mine' }));
    await press('Got it 🎉');
    expect(await screen.findByText('Got it 🎉')).toBeOnTheScreen();
    expect(server.calls('PATCH /wishlist/w1')[0].body).toEqual({ received: true });

    await press('Edit');
    const name = await screen.findByLabelText('What do you wish for?');
    expect(name.props.value).toBe('Lego flowers');
    await fireEvent.changeText(name, 'Lego orchid');
    await fireEvent(screen.getByLabelText('Really want'), 'valueChange', true);
    await press('Save');
    await waitFor(() => expect(server.calls('PATCH /wishlist/w1')).toHaveLength(2));
    expect(server.calls('PATCH /wishlist/w1')[1].body).toEqual({
      title: 'Lego orchid',
      link: 'https://shop.example/lego',
      price: '$25',
      note: 'the orchid one',
      starred: true,
    });

    await press('Edit');
    await press('Delete wish');
    expect(await screen.findByText("Add things you'd love. Bob can see your list.")).toBeOnTheScreen();
  });
});
