/**
 * Who is logged in. The root layout reads `status` to decide which screens exist:
 * - 'loading': reading saved tokens at startup (the splash screen stays up),
 * - 'signedOut': welcome, sign in, sign up,
 * - 'signedIn': the app.
 * The user's details (name, lock) are not kept here; screens fetch them with useMe().
 */
import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import {
  getTokens,
  onSessionExpired,
  restoreTokens,
  setTokens,
  toStoredTokens,
} from '@/api/client';
import { authApi } from '@/api/endpoints';
import type { LoginRequest, PasswordResetRequest, SignupRequest, TokenResponse } from '@/api/types';
import { forgetRegisteredPushToken, registeredPushToken } from '@/notifications/push';

import { loadTokens } from './token-storage';

export type AuthStatus = 'loading' | 'signedOut' | 'signedIn';

type AuthContextValue = {
  status: AuthStatus;
  signIn: (input: LoginRequest) => Promise<void>;
  signUp: (input: SignupRequest) => Promise<void>;
  /** Forgot password, last step: sets the new password and logs in. */
  resetPassword: (input: PasswordResetRequest) => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<AuthStatus>('loading');

  useEffect(() => {
    let cancelled = false;
    // The API client calls this when the refresh token is rejected: the session is over.
    onSessionExpired(() => {
      queryClient.clear();
      setStatus('signedOut');
    });
    loadTokens()
      .catch(() => null)
      .then((stored) => {
        if (cancelled) return;
        restoreTokens(stored);
        setStatus(stored ? 'signedIn' : 'signedOut');
      });
    return () => {
      cancelled = true;
      onSessionExpired(null);
    };
  }, [queryClient]);

  const startSession = useCallback(
    async (response: TokenResponse) => {
      await setTokens(toStoredTokens(response));
      queryClient.clear(); // never show a previous user's data
      setStatus('signedIn');
    },
    [queryClient],
  );

  const signIn = useCallback(async (input: LoginRequest) => startSession(await authApi.login(input)), [startSession]);
  const signUp = useCallback(async (input: SignupRequest) => startSession(await authApi.signup(input)), [startSession]);
  const resetPassword = useCallback(
    async (input: PasswordResetRequest) => startSession(await authApi.passwordReset(input)),
    [startSession],
  );

  const signOut = useCallback(async () => {
    const current = getTokens();
    // Tell the server, but never let a network problem keep someone logged in on this device.
    // With this phone's push token, so it stops getting this account's notifications.
    if (current) authApi.logout(current.refreshToken, registeredPushToken()).catch(() => {});
    forgetRegisteredPushToken();
    await setTokens(null);
    queryClient.clear();
    setStatus('signedOut');
  }, [queryClient]);

  const value = useMemo(
    () => ({ status, signIn, signUp, resetPassword, signOut }),
    [status, signIn, signUp, resetPassword, signOut],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>');
  return value;
}
