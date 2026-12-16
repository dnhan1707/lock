import { redirectSystemPath } from '@/app/+native-intent';
import { linkPath, parseLink } from '@/links/link';

describe('parseLink', () => {
  it.each([
    ['projectlock://invite/Xk3_abc-9', 'invite', 'Xk3_abc-9'],
    ['projectlock:///invite/Xk3', 'invite', 'Xk3'],
    ['/invite/Xk3', 'invite', 'Xk3'],
    ['invite/Xk3', 'invite', 'Xk3'],
    ['projectlock://invite/Xk3?utm=1', 'invite', 'Xk3'],
    ['exp://192.168.1.20:8081/--/invite/Xk3', 'invite', 'Xk3'], // Expo Go
    ['http://localhost:8081/invite/Xk3', 'invite', 'Xk3'],
    ['projectlock://breakup/Bk9', 'breakup', 'Bk9'],
    ['exp://192.168.1.20:8081/--/breakup/Bk9', 'breakup', 'Bk9'],
    ['http://localhost:8081/breakup/Bk9', 'breakup', 'Bk9'],
  ])('%s -> %s %s', (url, kind, token) => {
    expect(parseLink(url)).toEqual({ kind, token });
  });

  it.each(['projectlock://', '/', '/invites/current', 'projectlock://reinvite/x', '/invite/', '/breakups/x'])(
    'ignores %s',
    (url) => {
      expect(parseLink(url)).toBeNull();
    },
  );
});

describe('redirectSystemPath (every URL that opens the app)', () => {
  it('routes invite and breakup links to their screens', () => {
    expect(redirectSystemPath({ path: 'projectlock://invite/abc', initial: true })).toBe('/invite/abc');
    expect(redirectSystemPath({ path: 'projectlock://breakup/xyz', initial: true })).toBe('/breakup/xyz');
    expect(linkPath({ kind: 'breakup', token: 'xyz' })).toBe('/breakup/xyz');
  });

  it('leaves other URLs alone', () => {
    expect(redirectSystemPath({ path: '/sign-in', initial: false })).toBe('/sign-in');
  });
});
