/** One function per backend endpoint. Contract: technical-doc/api.md. */
import { api } from './client';
import type {
  CurrentInviteResponse,
  InviteCreatedResponse,
  InviteViewResponse,
  LockInfo,
  LoginRequest,
  MeResponse,
  MyInvite,
  SignupRequest,
  TokenResponse,
} from './types';

export const authApi = {
  signup: (body: SignupRequest) => api<TokenResponse>('POST', '/auth/signup', { body, auth: false }),
  login: (body: LoginRequest) => api<TokenResponse>('POST', '/auth/login', { body, auth: false }),
  logout: (refreshToken: string) =>
    api<void>('POST', '/auth/logout', { body: { refresh_token: refreshToken }, auth: false }),
};

export const meApi = {
  get: () => api<MeResponse>('GET', '/me'),
};

const encode = encodeURIComponent;

export const invitesApi = {
  create: () => api<InviteCreatedResponse>('POST', '/invites'),
  current: () => api<CurrentInviteResponse>('GET', '/invites/current'),
  cancelCurrent: () => api<MyInvite>('POST', '/invites/current/cancel'),
  view: (token: string) => api<InviteViewResponse>('GET', `/invites/${encode(token)}`),
  accept: (token: string) => api<LockInfo>('POST', `/invites/${encode(token)}/accept`),
  decline: (token: string) => api<{ status: 'declined' }>('POST', `/invites/${encode(token)}/decline`),
};

export const devApi = {
  unlock: () => api<void>('POST', '/dev/unlock'),
};
