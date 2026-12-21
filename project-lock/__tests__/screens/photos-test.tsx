/** Version 4 part 3: profile photos and the partner photo (versions/version4.md, "Part 3: Partner photo"). */
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { API_URL } from '@/config';

import { apiError, fakeApi, me } from '../support/fake-api';
import { PICKED, picker } from '../support/fake-photos';
import { seedStoredTokens } from '../support/memory-storage';

const APP_DIR = 'src/app';
const MY_PHOTO = '/photos/AAAAAAAAAAAAAAAAAAAAAAAA.jpg?expires=1&sig=mine';
const BOB_PHOTO = '/photos/BBBBBBBBBBBBBBBBBBBBBBBB.jpg?expires=1&sig=bob';
const BOB = { id: 'b', first_name: 'Bob', last_name: 'Tran' };
const LOOKUP_KEY = 'GET /users/lookup?phone=4155550101';

async function press(name: string) {
  await fireEvent.press(await screen.findByRole('button', { name }));
}

function photo(label: string) {
  return screen.getByLabelText(label);
}

/** Where an image loads from (expo-image keeps its source as a list). */
function uri(element: { props: Record<string, unknown> }): string {
  const source = element.props.source as { uri: string } | { uri: string }[];
  return Array.isArray(source) ? source[0].uri : source.uri;
}

const HIDDEN = { includeHiddenElements: true }; // initials and badges are decoration for screen readers

function profile(overrides: Record<string, unknown> = {}) {
  return {
    first_name: 'Carol',
    last_name: 'Le',
    status: 'single',
    locked_since: null,
    past_locks: [],
    is_me: false,
    joined_at: '2026-03-09T14:30:00Z',
    leaving: false,
    photo_url: null,
    photo_is_own: false,
    ...overrides,
  };
}

async function lookUp(result: Record<string, unknown>) {
  const server = fakeApi({
    [LOOKUP_KEY]: { status: 200, body: { profile: profile(result) } },
    'POST /photos/BBBBBBBBBBBBBBBBBBBBBBBB.jpg/reports': { status: 204 },
  });
  await renderRouter(APP_DIR, { initialUrl: '/lookup' });
  await fireEvent.changeText(screen.getByLabelText('Phone number'), '4155550101');
  await press('Search');
  await screen.findByText('Carol Le');
  return server;
}

beforeEach(() => seedStoredTokens({ accessToken: 'access', refreshToken: 'refresh' }));

describe('your photo', () => {
  function profileServer(start: Record<string, unknown> = {}) {
    let current: Record<string, unknown> = { ...start };
    const server = fakeApi({
      'GET /me': () => ({ status: 200, body: me(current) }),
      'GET /me/history': { status: 200, body: { entries: [] } },
      'PUT /me/photo': () => {
        current = { ...current, photo_url: MY_PHOTO };
        return { status: 200, body: { photo_url: MY_PHOTO } };
      },
      'DELETE /me/photo': () => {
        current = { ...current, photo_url: null };
        return { status: 204 };
      },
      'PUT /me/photo-sharing': (req) => {
        current = { ...current, share_photo: (req.body as { share: boolean }).share };
        return { status: 204 };
      },
    });
    return server;
  }

  it('adds a photo from the library: the file itself is sent, and the photo shows', async () => {
    const server = profileServer();
    await renderRouter(APP_DIR, { initialUrl: '/profile' });
    expect(await screen.findByText('No photo yet. People see your initial.')).toBeOnTheScreen();

    await press('Add photo');
    expect(await screen.findByText('Looking good! 📸')).toBeOnTheScreen();
    const [upload] = server.calls('PUT /me/photo');
    expect(upload.raw).toBe(PICKED.data);
    expect(upload.contentType).toBe('image/jpeg');
    expect(picker.sources).toEqual(['library']);
    // The photo is loaded from the API address plus the link the backend gave.
    expect(uri(screen.getAllByLabelText('Your photo')[0])).toBe(`${API_URL}${MY_PHOTO}`);
    expect(screen.getByRole('button', { name: 'Change photo' })).toBeOnTheScreen();
  });

  it('takes a photo with the camera', async () => {
    const server = profileServer();
    await renderRouter(APP_DIR, { initialUrl: '/profile' });
    await press('Take a photo');
    await screen.findByText('Looking good! 📸');
    expect(picker.sources).toEqual(['camera']);
    expect(server.calls('PUT /me/photo')).toHaveLength(1);
  });

  it('closing the picker changes nothing', async () => {
    picker.next = 'cancel';
    const server = profileServer();
    await renderRouter(APP_DIR, { initialUrl: '/profile' });
    await press('Add photo');
    await waitFor(() => expect(picker.sources).toEqual(['library']));
    expect(server.calls('PUT /me/photo')).toHaveLength(0);
    expect(screen.getByText('No photo yet. People see your initial.')).toBeOnTheScreen();
  });

  it('camera access denied: says how to fix it', async () => {
    picker.next = 'no-camera';
    const server = profileServer();
    await renderRouter(APP_DIR, { initialUrl: '/profile' });
    await press('Take a photo');
    expect(await screen.findByText('Allow camera access in your phone settings to take a photo.')).toBeOnTheScreen();
    expect(server.calls('PUT /me/photo')).toHaveLength(0);
  });

  it('a file the backend refuses shows its message', async () => {
    const server = profileServer();
    server.set({ 'PUT /me/photo': apiError(422, 'INVALID_PHOTO', "This file isn't a photo we can use.") });
    await renderRouter(APP_DIR, { initialUrl: '/profile' });
    await press('Add photo');
    expect(await screen.findByText("This file isn't a photo we can use.")).toBeOnTheScreen();
  });

  it('removes the photo', async () => {
    const server = profileServer({ photo_url: MY_PHOTO });
    await renderRouter(APP_DIR, { initialUrl: '/profile' });
    await press('Remove photo');
    expect(await screen.findByText('No photo yet. People see your initial.')).toBeOnTheScreen();
    expect(server.calls('DELETE /me/photo')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Remove photo' })).toBeNull();
  });

  it('turns sharing with the partner\'s profile off and on', async () => {
    const server = profileServer();
    await renderRouter(APP_DIR, { initialUrl: '/profile' });
    const toggle = await screen.findByLabelText("Show my photo on my partner's profile");
    expect(toggle.props.value).toBe(true); // on by default

    await fireEvent(toggle, 'valueChange', false);
    await waitFor(() => expect(server.calls('PUT /me/photo-sharing')).toHaveLength(1));
    expect(server.calls('PUT /me/photo-sharing')[0].body).toEqual({ share: false });
    await waitFor(() => expect(screen.getByLabelText("Show my photo on my partner's profile").props.value).toBe(false));
  });
});

describe("the partner's face", () => {
  it('my profile shows my partner\'s photo while locked', async () => {
    fakeApi({
      'GET /me': {
        status: 200,
        body: me({ photo_url: MY_PHOTO, lock: { relationship_id: 'r', locked_at: '2026-12-01T10:00:00Z', partner: { ...BOB, photo_url: BOB_PHOTO } } }),
      },
      'GET /me/history': { status: 200, body: { entries: [] } },
    });
    await renderRouter(APP_DIR, { initialUrl: '/profile' });
    await screen.findByText('Alice Nguyen');
    expect(uri(photo("Bob's photo"))).toBe(`${API_URL}${BOB_PHOTO}`);
    expect(screen.getByText(/While locked, they see your partner's face/)).toBeOnTheScreen();
  });

  it('a partner with no shared photo: their initial with a heart, never my own photo on top', async () => {
    fakeApi({
      'GET /me': {
        status: 200,
        body: me({ photo_url: MY_PHOTO, lock: { relationship_id: 'r', locked_at: '2026-12-01T10:00:00Z', partner: { ...BOB, photo_url: null } } }),
      },
      'GET /me/history': { status: 200, body: { entries: [] } },
    });
    await renderRouter(APP_DIR, { initialUrl: '/profile' });
    await screen.findByText('Alice Nguyen');
    expect(screen.queryByLabelText("Bob's photo")).toBeNull();
    expect(screen.getByText('B', HIDDEN)).toBeOnTheScreen();
    expect(screen.getByText('❤️', HIDDEN)).toBeOnTheScreen();
    // The only photo of me on the page is in the "Your photo" settings.
    expect(screen.getAllByLabelText('Your photo')).toHaveLength(1);
  });

  it('the locked home shows both faces', async () => {
    fakeApi({
      'GET /me': {
        status: 200,
        body: me({ photo_url: MY_PHOTO, lock: { relationship_id: 'r', locked_at: '2026-12-01T10:00:00Z', partner: { ...BOB, photo_url: BOB_PHOTO } } }),
      },
      'GET /lock/breakup-requests/current': { status: 200, body: { request: null } },
    });
    await renderRouter(APP_DIR, { initialUrl: '/' });
    await screen.findByText('Alice & Bob');
    expect(uri(photo('Your photo'))).toBe(`${API_URL}${MY_PHOTO}`);
    expect(uri(photo("Bob's photo"))).toBe(`${API_URL}${BOB_PHOTO}`);
  });

  it('invite screens say photos are shared while locked', async () => {
    fakeApi({
      'GET /me': { status: 200, body: me() },
      'GET /invites/current': {
        status: 200,
        body: {
          invite: { id: 'inv1', status: 'pending', expires_at: '2099-01-01T00:00:00Z', created_at: '2026-12-01T00:00:00Z', resolved_at: null, responder: null },
        },
      },
    });
    await renderRouter(APP_DIR, { initialUrl: '/' });
    expect(await screen.findByText(/While you're locked, your photo shows on each other's profile/)).toBeOnTheScreen();
  });
});

describe('lookups', () => {
  it('single with a photo: their own face, and it can be reported', async () => {
    const server = await lookUp({ photo_url: BOB_PHOTO, photo_is_own: true });
    expect(uri(photo("Carol's photo"))).toBe(`${API_URL}${BOB_PHOTO}`);

    await press('Report photo');
    expect(await screen.findByText("What's wrong with this photo?")).toBeOnTheScreen();
    await press('Nudity or sexual content');
    expect(await screen.findByText('Thanks for telling us')).toBeOnTheScreen();
    expect(server.calls('POST /photos/BBBBBBBBBBBBBBBBBBBBBBBB.jpg/reports')[0].body).toEqual({ reason: 'nudity' });
  });

  it("locked: their partner's face with a lock", async () => {
    await lookUp({ status: 'locked', locked_since: '2026-12-01T10:00:00Z', photo_url: BOB_PHOTO, photo_is_own: false });
    expect(photo("Their partner's photo")).toBeOnTheScreen();
    expect(screen.queryByLabelText("Carol's photo")).toBeNull();
    expect(screen.getByTestId('avatar-badge', HIDDEN)).toBeOnTheScreen();
  });

  it('locked, partner face not shared: a heart, no initial', async () => {
    await lookUp({ status: 'locked', locked_since: '2026-12-01T10:00:00Z' });
    expect(screen.getByLabelText('Locked')).toBeOnTheScreen();
    expect(screen.queryByText('C', HIDDEN)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Report photo' })).toBeNull();
  });

  it('single without a photo: the initial', async () => {
    await lookUp({});
    expect(screen.getByText('C', HIDDEN)).toBeOnTheScreen();
    expect(screen.queryByLabelText('Locked')).toBeNull();
  });

  it('your own lookup has no Report button', async () => {
    await lookUp({ photo_url: BOB_PHOTO, photo_is_own: true, is_me: true });
    expect(screen.getByText('This is what others see.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Report photo' })).toBeNull();
  });
});
