/** One function per backend endpoint. Contract: technical-doc/api.md. */
import { api, type RawBody } from './client';
import type {
  BreakupRequestCreated,
  BreakupViewResponse,
  CodeSentResponse,
  CurrentBreakupRequestResponse,
  CurrentInviteResponse,
  DeletionInfo,
  HistoryEntry,
  HistoryResponse,
  InviteCreatedResponse,
  InviteViewResponse,
  LockInfo,
  LookupResponse,
  LoginRequest,
  MeResponse,
  MyBreakupRequest,
  MyInvite,
  PasswordResetRequest,
  PhoneRequest,
  PhotoReportReason,
  SignupRequest,
  TokenResponse,
} from './types';

export const authApi = {
  /** Signup step 1: send a code to the number (409 PHONE_TAKEN if it already has an account). */
  signupCode: (body: PhoneRequest) => api<CodeSentResponse>('POST', '/auth/signup/code', { body, auth: false }),
  /** Signup step 2: the form plus the code. */
  signup: (body: SignupRequest) => api<TokenResponse>('POST', '/auth/signup', { body, auth: false }),
  login: (body: LoginRequest) => api<TokenResponse>('POST', '/auth/login', { body, auth: false }),
  /** Forgot password. Step 1 answers the same whether or not the number has an account. */
  passwordResetCode: (body: PhoneRequest) =>
    api<CodeSentResponse>('POST', '/auth/password-reset/code', { body, auth: false }),
  passwordReset: (body: PasswordResetRequest) =>
    api<TokenResponse>('POST', '/auth/password-reset', { body, auth: false }),
  /** `pushToken`: this phone stops getting the account's notifications. */
  logout: (refreshToken: string, pushToken: string | null = null) =>
    api<void>('POST', '/auth/logout', {
      body: pushToken ? { refresh_token: refreshToken, push_token: pushToken } : { refresh_token: refreshToken },
      auth: false,
    }),
};

export const meApi = {
  get: () => api<MeResponse>('GET', '/me'),
  /** Accounts made before v3 verify their number once. */
  phoneVerificationCode: () => api<CodeSentResponse>('POST', '/me/phone-verification/code'),
  verifyPhone: (code: string) => api<void>('POST', '/me/phone-verification', { body: { code } }),
  history: () => api<HistoryResponse>('GET', '/me/history'),
  dismissLockEndedNotice: (relationshipId: string) =>
    api<void>('POST', '/me/lock-ended-notice/dismiss', { body: { relationship_id: relationshipId } }),
  scheduleDeletion: () => api<DeletionInfo>('POST', '/me/deletion'),
  cancelDeletion: () => api<void>('DELETE', '/me/deletion'),
  /** This phone gets my notifications (v4). Safe to repeat. */
  registerPushToken: (token: string) => api<void>('PUT', '/me/push-token', { body: { token } }),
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

/** Profile photos (v4 part 3). Photo links in responses are relative and expire: see photoSource(). */
export const photosApi = {
  /** The photo file itself as the body (JPEG, PNG or HEIC, up to 5 MB). */
  upload: (photo: RawBody) => api<{ photo_url: string }>('PUT', '/me/photo', { raw: photo }),
  remove: () => api<void>('DELETE', '/me/photo'),
  setSharing: (share: boolean) => api<void>('PUT', '/me/photo-sharing', { body: { share } }),
  report: (key: string, reason: PhotoReportReason) =>
    api<void>('POST', `/photos/${encode(key)}/reports`, { body: { reason } }),
};

/** Look someone up by their full phone number (30 per hour). */
export const lookupApi = {
  lookup: (phone: string) => api<LookupResponse>('GET', `/users/lookup?phone=${encode(phone)}`),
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
