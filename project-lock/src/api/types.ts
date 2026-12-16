/**
 * Friendly names for the API shapes. They come from schema.d.ts, which is generated from the backend:
 *   npm run api:types   (with the backend running)
 * Never edit schema.d.ts by hand. If the backend changes, regenerate it and let TypeScript show what broke.
 */
import type { components } from './schema';

type Schemas = components['schemas'];

export type TokenResponse = Schemas['TokenResponse'];
export type SignupRequest = Schemas['SignupRequest'];
export type LoginRequest = Schemas['LoginRequest'];
export type MeResponse = Schemas['MeResponse'];
export type LockInfo = Schemas['LockInfo'];
export type UserSummary = Schemas['UserSummary'];
export type InviteCreatedResponse = Schemas['InviteCreatedResponse'];
export type CurrentInviteResponse = Schemas['CurrentInviteResponse'];
export type MyInvite = Schemas['MyInvite'];
export type InviteViewResponse = Schemas['InviteViewResponse'];
export type InviteStatus = MyInvite['status'];
export type HistoryEntry = Schemas['HistoryEntry'];
export type HistoryResponse = Schemas['HistoryResponse'];
export type BreakupRequestCreated = Schemas['BreakupRequestCreated'];
export type MyBreakupRequest = Schemas['MyBreakupRequest'];
export type CurrentBreakupRequestResponse = Schemas['CurrentBreakupRequestResponse'];
export type BreakupViewResponse = Schemas['BreakupViewResponse'];
export type DeletionInfo = Schemas['DeletionInfo'];
export type PhoneRequest = Schemas['PhoneRequest'];
export type CodeSentResponse = Schemas['CodeSentResponse'];
export type PasswordResetRequest = Schemas['PasswordResetRequest'];
export type LookupResponse = Schemas['LookupResponse'];
export type PublicProfile = Schemas['PublicProfile'];
export type PhotoReportReason = Schemas['PhotoReportRequest']['reason'];

// Version 5 "Together".
export type Mood = Schemas['MoodRequest']['mood'];
export type MoodInfo = Schemas['MoodInfo'];
export type PlanKind = Schemas['PlanInfo']['kind'];
export type PlanInfo = Schemas['PlanInfo'];
export type PlanUpdate = Schemas['PlanUpdate'];
export type WishInfo = Schemas['WishInfo'];
export type PartnerWishInfo = Schemas['PartnerWishInfo'];
export type WishCreate = Schemas['WishCreate'];
export type WishUpdate = Schemas['WishUpdate'];

/** The error body every backend error uses. */
export type ErrorBody = { code: string; message: string; details?: unknown };
