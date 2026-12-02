import { redirectSystemPath } from '@/app/+native-intent';
import { invitePath, inviteTokenFromUrl } from '@/invites/invite-link';

describe('inviteTokenFromUrl', () => {
  it.each([
    ['projectlock://invite/Xk3_abc-9', 'Xk3_abc-9'],
    ['projectlock:///invite/Xk3', 'Xk3'],
    ['/invite/Xk3', 'Xk3'],
    ['invite/Xk3', 'Xk3'],
    ['projectlock://invite/Xk3?utm=1', 'Xk3'],
    ['exp://192.168.1.20:8081/--/invite/Xk3', 'Xk3'], // Expo Go
    ['http://localhost:8081/invite/Xk3', 'Xk3'],
  ])('%s -> %s', (url, token) => {
    expect(inviteTokenFromUrl(url)).toBe(token);
  });

  it.each(['projectlock://', '/', '/invites/current', 'projectlock://reinvite/x', '/invite/'])(
    'ignores %s',
    (url) => {
      expect(inviteTokenFromUrl(url)).toBeNull();
    },
  );
});

describe('redirectSystemPath (every URL that opens the app)', () => {
  it('routes invite links to the invite screen', () => {
    expect(redirectSystemPath({ path: 'projectlock://invite/abc', initial: true })).toBe(invitePath('abc'));
  });

  it('leaves other URLs alone', () => {
    expect(redirectSystemPath({ path: '/sign-in', initial: false })).toBe('/sign-in');
  });
});
