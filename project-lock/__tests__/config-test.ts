import { resolveApiUrl } from '@/config';

describe('resolveApiUrl (where the app finds the backend)', () => {
  it('uses EXPO_PUBLIC_API_URL when set, without a trailing slash', () => {
    expect(
      resolveApiUrl({ envUrl: 'https://api.example.com/', devServerHostUri: '192.168.1.20:8081', platform: 'ios' }),
    ).toBe('https://api.example.com');
  });

  it("on a real phone in development, uses the computer's address the app was loaded from", () => {
    expect(resolveApiUrl({ envUrl: undefined, devServerHostUri: '192.168.5.235:8081', platform: 'ios' })).toBe(
      'http://192.168.5.235:8000',
    );
    expect(resolveApiUrl({ envUrl: '', devServerHostUri: '192.168.5.235:8081', platform: 'android' })).toBe(
      'http://192.168.5.235:8000',
    );
  });

  it('ignores a path after the dev server address', () => {
    expect(resolveApiUrl({ envUrl: undefined, devServerHostUri: '10.0.0.5:8081/--/', platform: 'ios' })).toBe(
      'http://10.0.0.5:8000',
    );
  });

  it('web uses localhost (the browser runs on the computer)', () => {
    expect(resolveApiUrl({ envUrl: undefined, devServerHostUri: 'localhost:8081', platform: 'web' })).toBe(
      'http://localhost:8000',
    );
  });

  it('without a dev server (a release build): localhost, or 10.0.2.2 on Android', () => {
    expect(resolveApiUrl({ envUrl: undefined, devServerHostUri: undefined, platform: 'ios' })).toBe(
      'http://localhost:8000',
    );
    expect(resolveApiUrl({ envUrl: undefined, devServerHostUri: undefined, platform: 'android' })).toBe(
      'http://10.0.2.2:8000',
    );
  });
});
