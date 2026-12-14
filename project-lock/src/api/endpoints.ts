/** One function per backend endpoint. Contract: technical-doc/api.md. */
import { api } from './client';
import type {
  BreakupRequestCreated,
  BreakupViewResponse,
  CurrentBreakupRequestResponse,
  CurrentInviteResponse,
  DeletionInfo,
  HistoryEntry,
  HistoryResponse,
  InviteCreatedResponse,
  InviteViewResponse,
  LockInfo,
  LoginRequest,
  MeResponse,
  MyBreakupRequest,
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
  history: () => api<HistoryResponse>('GET', '/me/history'),
  dismissLockEndedNotice: (relationshipId: string) =>
    api<void>('POST', '/me/lock-ended-notice/dismiss', { body: { relationship_id: relationshipId } }),
  scheduleDeletion: () => api<DeletionInfo>('POST', '/me/deletion'),
  cancelDeletion: () => api<void>('DELETE', '/me/deletion'),
  removeNow: () => api<void>('DELETE', '/me'),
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

/** Your current lock: end it alone, or ask your partner to end it together. */
export const lockApi = {
  end: () => api<HistoryEntry>('POST', '/lock/end'),
  createBreakupRequest: () => api<BreakupRequestCreated>('POST', '/lock/breakup-requests'),
  currentBreakupRequest: () => api<CurrentBreakupRequestResponse>('GET', '/lock/breakup-requests/current'),
  cancelBreakupRequest: () => api<MyBreakupRequest>('POST', '/lock/breakup-requests/current/cancel'),
};

/** The partner's side of an "end it together" link. */
export const breakupsApi = {
  view: (token: string) => api<BreakupViewResponse>('GET', `/breakups/${encode(token)}`),
  agree: (token: string) => api<HistoryEntry>('POST', `/breakups/${encode(token)}/agree`),
  decline: (token: string) => api<{ status: 'declined' }>('POST', `/breakups/${encode(token)}/decline`),
};
