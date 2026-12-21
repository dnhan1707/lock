# What tool:
- FastAPI. Interactive docs at http://localhost:8000/docs while the backend runs.

# Conventions

- JSON in and out. Timestamps are ISO 8601 in UTC (`2026-11-28T19:29:01Z`). IDs are UUIDs.
- **Auth:** protected routes need the header `Authorization: Bearer <access_token>`.
  - The access token is a JWT that lasts **15 minutes** (`expires_in` is in seconds).
  - The refresh token lasts **30 days** and is single-use: every `/auth/refresh` returns a new pair and kills the old refresh token.
  - The app stores both tokens in secure storage. When a request gets `401 INVALID_TOKEN`, call `/auth/refresh` and retry once. If refresh fails too, send the user to login.
- **Phone numbers** are stored in E.164 (`+14155550100`). A number typed without `+country code` is read with `region` (2-letter country code, default `US`). So `(415) 555-0100` and `+1 415 555 0100` are the same account.

## Error format

Every error, from any route, has this shape:

```json
{ "code": "PHONE_TAKEN", "message": "An account with this phone number already exists.", "details": null }
```

- `code` is stable. The app switches on it to pick the screen or message.
- `message` is human-readable and may change.
- `details` is usually `null`. For `VALIDATION_ERROR` it lists the bad fields (`loc`, `msg`, `type`). Submitted values are never echoed back.

| Code | HTTP | Meaning |
| --- | --- | --- |
| `VALIDATION_ERROR` | 422 | A field is missing or breaks a rule (see `details`). |
| `INVALID_PHONE` | 422 | The phone number cannot be parsed or is not a real number. |
| `PHONE_TAKEN` | 409 | Signup with a phone that already has an account. |
| `INVALID_CREDENTIALS` | 401 | Login failed. Same code for unknown phone and wrong password, on purpose. |
| `INVALID_REFRESH_TOKEN` | 401 | Refresh token unknown, expired, revoked, or reused. Log in again. |
| `NOT_AUTHENTICATED` | 401 | No `Authorization` header. |
| `INVALID_TOKEN` | 401 | Access token invalid or expired. Refresh and retry. |
| `INVITE_NOT_FOUND` | 404 | No invite has this token (mistyped or made-up link). |
| `INVITE_EXPIRED` | 410 | The invite is past its 24 hours. |
| `INVITE_CLOSED` | 409 | The invite was accepted, declined, cancelled, or replaced. |
| `OWN_INVITE` | 409 | You tried to accept or decline your own invite. |
| `ALREADY_LOCKED` | 409 | You are already locked. `details.partner` says with whom, so the app can show the Locked screen. |
| `NO_PENDING_INVITE` | 409 | Cancel was called with no open invite. |
| `NOT_LOCKED` | 409 | You are single, so there is no lock to end or ask about. Also returned to the slower of two simultaneous "end lock" calls. |
| `NO_PENDING_BREAKUP_REQUEST` | 409 | Cancel was called with no open "end together" request of yours. |
| `BREAKUP_LINK_NOT_FOUND` | 404 | No breakup link has this token. |
| `BREAKUP_NOT_FOR_YOU` | 403 | Only the partner in that lock can answer a breakup link. |
| `OWN_BREAKUP_LINK` | 409 | You tried to agree to or decline your own breakup link. |
| `LOCK_ALREADY_ENDED` | 409 | The lock this breakup link belongs to has already ended. |
| `BREAKUP_LINK_EXPIRED` | 410 | The breakup link is past its 24 hours. |
| `BREAKUP_LINK_CLOSED` | 409 | The breakup link was declined, cancelled, or replaced. |
| `DELETION_PENDING` | 409 | Your account is scheduled for deletion, so you can't send or accept invites. Cancel the deletion first. |
| `NO_DELETION_PENDING` | 409 | Cancel deletion was called but nothing is scheduled. |
| `PHONE_NOT_VERIFIED` | 403 | Your account hasn't verified its phone number (made before v3). Only `GET /me`, the phone-verification routes and auth routes work. |
| `PHONE_ALREADY_VERIFIED` | 409 | Asked for a verification code, but the number is already verified. |
| `INVALID_CODE` | 400 | The code is wrong, or there is no code waiting for this number. `details.attempts_left` when a code was waiting. |
| `CODE_EXPIRED` | 400 | The code is older than 10 minutes. Ask for a new one. |
| `TOO_MANY_ATTEMPTS` | 400 | 5 wrong tries: this code no longer works. Ask for a new one. |
| `CODE_RECENTLY_SENT` | 429 | A code was sent less than 30 seconds ago. `details.retry_after` is the wait in seconds. |
| `TOO_MANY_LOOKUPS` | 429 | More than 30 lookups in the last hour. `details.retry_after` is the wait in seconds. |
| `VERIFICATION_UNAVAILABLE` | 503 | Codes are switched off on this server (`VERIFICATION_FIXED_CODE` is empty). |
| `NOT_FOUND`, `METHOD_NOT_ALLOWED`, ... | 4xx | Framework errors use the HTTP status name as the code. |

# API lists

## Version 1

| Method | Path | Auth | Status |
| --- | --- | --- | --- |
| GET | `/health` | no | Done |
| POST | `/auth/signup` | no | Done |
| POST | `/auth/login` | no | Done |
| POST | `/auth/refresh` | no | Done |
| POST | `/auth/logout` | no | Done |
| GET | `/me` | yes | Done |
| POST | `/invites` | yes | Done |
| GET | `/invites/current` | yes | Done |
| POST | `/invites/current/cancel` | yes | Done |
| GET | `/invites/{token}` | yes | Done |
| POST | `/invites/{token}/accept` | yes | Done |
| POST | `/invites/{token}/decline` | yes | Done |
| POST | `/dev/unlock` | yes | Done (dev only) |

### `POST /auth/signup`

Create an account and log in. **Since v3** this needs a `code` from [`POST /auth/signup/code`](#post-authsignupcode) first.

Request:
```json
{ "phone": "(415) 555-0100", "region": "US", "password": "at least 8 chars", "first_name": "Alice", "last_name": "Nguyen", "code": "<the code>" }
```
- `region` is optional (default `US`). Ignored when `phone` starts with `+`.
- `password`: 8 to 128 characters.
- `first_name`, `last_name`: 1 to 50 characters, surrounding spaces are trimmed.
- `code` (v3): the code sent to the phone. The account is created with a verified number.

Response `201`: a [token pair](#token-pair).

Errors: `409 PHONE_TAKEN`, `422 INVALID_PHONE`, `422 VALIDATION_ERROR`, and the [code errors](#codes-how-they-work).

### `POST /auth/login`

Request:
```json
{ "phone": "+1 415 555 0100", "password": "..." }
```
`region` is optional, as in signup.

Response `200`: a [token pair](#token-pair).

Errors: `401 INVALID_CREDENTIALS`.

### `POST /auth/refresh`

Swap a refresh token for a new pair. The old refresh token stops working.

Request:
```json
{ "refresh_token": "..." }
```

Response `200`: a [token pair](#token-pair).

Errors: `401 INVALID_REFRESH_TOKEN`. If an already-used refresh token is sent again, the server treats it as stolen and **logs out every session of that user**.

### `POST /auth/logout`

Request:
```json
{ "refresh_token": "...", "push_token": "ExponentPushToken[...]" }
```
`push_token` is optional (Version 4): this phone stops getting the account's notifications.

Response `204`, no body. Always succeeds, even for an unknown token. The app should also delete both tokens from its storage. The access token keeps working until it expires (at most 15 minutes).

### `GET /me`

The logged-in user and their lock state. The app calls this on start to choose between the Single and Locked home screens.

Response `200`, single:
```json
{
  "id": "05ef02a2-57ca-4393-8412-a5faed2fb514",
  "phone": "+14155550100",
  "first_name": "Alice",
  "last_name": "Nguyen",
  "created_at": "2026-11-28T19:20:00Z",
  "lock": null
}
```

Response `200`, locked:
```json
{
  "id": "05ef02a2-...",
  "phone": "+14155550100",
  "first_name": "Alice",
  "last_name": "Nguyen",
  "created_at": "2026-11-28T19:20:00Z",
  "lock": {
    "relationship_id": "bedeb54f-...",
    "locked_at": "2026-11-28T19:29:01Z",
    "partner": { "id": "6f4ae0ca-...", "first_name": "Ben", "last_name": "Tran" }
  }
}
```

Errors: `401 NOT_AUTHENTICATED`, `401 INVALID_TOKEN`.

### Invites: how the flow fits together

1. A calls `POST /invites` and shares the returned `link`.
2. B opens the link. The app takes the token from it and calls `GET /invites/{token}` to choose the screen.
3. B calls `POST /invites/{token}/accept` or `/decline`.
4. A's waiting screen polls `GET /invites/current` (no push in v1) and sees the new status.
5. Both apps call `GET /me` and get the same `lock`.

Who is acting always comes from the access token. Which invite comes from the token in the link, so anyone logged in who has the link can answer it.

**Invite statuses:** `pending`, `expired` (pending but past `expires_at`, computed, never stored), `accepted`, `declined`, `cancelled` (by the sender, or replaced by their newer invite), `superseded` (closed because its sender got locked through another invite).

### `POST /invites`

Create an invite. Any open invite you had becomes `cancelled`. No body.

Response `201`:
```json
{
  "id": "…",
  "token": "Xk3…",
  "link": "projectlock://invite/Xk3…",
  "status": "pending",
  "expires_at": "2026-12-02T10:00:00Z",
  "created_at": "2026-12-01T10:00:00Z"
}
```
`link` is the `INVITE_LINK_BASE` setting followed by the token. The default is `projectlock://invite/`; local Docker development uses `http://localhost:8081/invite/` so links open the web build. The `token` is returned **only here**. The server stores only its hash, so it cannot be shown again. Make a new invite instead.

Errors: `409 ALREADY_LOCKED`.

### `GET /invites/current`

Your most recent invite, whatever its status. The waiting screen polls this every few seconds.

Response `200`:
```json
{
  "invite": {
    "id": "…",
    "status": "accepted",
    "expires_at": "…",
    "created_at": "…",
    "resolved_at": "…",
    "responder": { "id": "…", "first_name": "Bob", "last_name": "Tran" }
  }
}
```
`invite` is `null` if you never sent one. `responder` is `null` until someone accepts or declines.

### `POST /invites/current/cancel`

Cancel your open invite. Its link stops working. Response `200`: the same object as `invite` above, with `status: "cancelled"`.

Errors: `409 NO_PENDING_INVITE` (none open, or it already expired).

### `GET /invites/{token}`

What the person who opened the link sees. Read-only: it changes nothing.

Response `200`:
```json
{
  "status": "pending",
  "sender": { "id": "…", "first_name": "Alice", "last_name": "Nguyen" },
  "expires_at": "…",
  "can_accept": true,
  "reason": null
}
```

When `can_accept` is `false`, `reason` is the first that applies:

| `reason` | Screen |
| --- | --- |
| `own_invite` | "This is your invite. Send it to your partner." |
| `you_are_locked` | "You're already locked." (go to the Locked screen) |
| `expired` | "This invite has expired. Ask for a new one." |
| `closed` | "This invite is no longer valid." (accepted, declined, cancelled, or superseded) |
| `sender_is_locked` | "This invite is no longer available." |

The sender's phone number is never included.

Errors: `404 INVITE_NOT_FOUND`.

### `POST /invites/{token}/accept`

Lock in with the sender. No body. Everything is checked again at this moment (the `GET` above may be out of date), and the lock is created in one transaction. All other open invites from either person become `superseded`.

Response `200`: the lock, same shape as `lock` in `GET /me`:
```json
{ "relationship_id": "…", "locked_at": "…", "partner": { "id": "…", "first_name": "Alice", "last_name": "Nguyen" } }
```

**Safe to repeat.** Accepting an invite you already accepted returns the same lock, so a double tap or a retry after a network drop is harmless.

Errors, checked in this order: `404 INVITE_NOT_FOUND`, `409 OWN_INVITE`, `409 ALREADY_LOCKED` (with `details.partner`), `410 INVITE_EXPIRED`, `409 INVITE_CLOSED`.

If two people accept each other's invites at the same moment, exactly one lock is created. The other request gets `409 ALREADY_LOCKED` naming the partner, so both apps end on the Locked screen.

### `POST /invites/{token}/decline`

No body. Response `200`: `{ "status": "declined" }`. Declining again is harmless.

Errors: `404 INVITE_NOT_FOUND`, `409 OWN_INVITE`, `410 INVITE_EXPIRED`, `409 INVITE_CLOSED`.

### `POST /dev/unlock` (development only)

Same as `POST /lock/end` (Version 2), kept for scripts and tests. Answers `404 NOT_FOUND` when `APP_ENV=production`.

Response `204`, no body. Errors: `409 NOT_LOCKED`.

### Token pair

Returned by signup, login, and refresh:
```json
{ "access_token": "eyJ...", "refresh_token": "Xk3...", "token_type": "bearer", "expires_in": 900 }
```

## Version 2

Spec: [versions/version2.md](../versions/version2.md). Ending a lock, the "your lock ended" notice, and history.

| Method | Path | Auth | Status |
| --- | --- | --- | --- |
| POST | `/lock/end` | yes | Done |
| POST | `/lock/breakup-requests` | yes | Done |
| GET | `/lock/breakup-requests/current` | yes | Done |
| POST | `/lock/breakup-requests/current/cancel` | yes | Done |
| GET | `/breakups/{token}` | yes | Done |
| POST | `/breakups/{token}/agree` | yes | Done |
| POST | `/breakups/{token}/decline` | yes | Done |
| GET | `/me/history` | yes | Done |
| POST | `/me/lock-ended-notice/dismiss` | yes | Done |
| POST | `/me/deletion` | yes | Done |
| DELETE | `/me/deletion` | yes | Done |
| DELETE | `/me` | yes | Removed in Version 4 (`405`) |

### History entry

Several endpoints return one lock as seen by **one** of its two people:
```json
{
  "relationship_id": "bedeb54f-...",
  "partner": { "id": "6f4ae0ca-...", "first_name": "Bob", "last_name": "Tran" },
  "locked_at": "2026-11-28T19:29:01Z",
  "ended_at": "2026-12-13T10:00:00Z",
  "ended_by": "me"
}
```
- `ended_by`: `me` ("You ended the lock with Bob."), `partner` ("Bob ended the lock with you."), `both` ("You and Bob ended the lock together."), or `null` while the lock is active.
- `partner` is `null` if their account was deleted ("a deleted account").

### `GET /me` (Version 2 addition)

Adds `lock_ended_notice`: a history entry for a lock that ended and that you have **not been shown yet**, or `null`. The person who ended it never gets one; the other person does. The app shows it once ("Alice ended your lock."), then calls `POST /me/lock-ended-notice/dismiss`.

### `POST /me/lock-ended-notice/dismiss`

Body: `{ "relationship_id": "bedeb54f-..." }`. Marks that notice (and any older unseen one) as shown. Repeating it does nothing. Response `204`.

### `GET /me/history`

`{ "entries": [ <history entry>, ... ] }`, newest first. The active lock, if any, is first with `ended_at` and `ended_by` null. Only your own history; there is no way to read someone else's in v2.

### `POST /lock/end`

End your lock now, alone. Your partner is not asked. Any open "end together" link on the lock stops working (`superseded`). Response `200`: the history entry (`ended_by: "me"`).

If both people call this at the same moment, one wins (`200`) and the other gets `409 NOT_LOCKED`; the loser then sees the winner's breakup as their `lock_ended_notice`.

Errors: `409 NOT_LOCKED`.

### Ending together: how the flow fits together

1. Alice calls `POST /lock/breakup-requests` and shares the `link` (`projectlock://breakup/<token>`) with Bob.
2. Both apps poll `GET /lock/breakup-requests/current` to show the request's state on the Locked screen.
3. Bob opens the link: `GET /breakups/{token}`, then `POST /breakups/{token}/agree` or `/decline`.
4. On agree, the lock ends for both (`ended_by: "both"`). Alice learns it from `lock_ended_notice`.

### `POST /lock/breakup-requests`

Create an "end it together" link. One open request per lock: a new one (from either person) cancels the previous one. Expires after 24 hours.

Response `201`:
```json
{
  "id": "…",
  "token": "Xk3…",
  "link": "projectlock://breakup/Xk3…",
  "status": "pending",
  "expires_at": "2026-12-14T10:00:00Z",
  "created_at": "2026-12-13T10:00:00Z"
}
```
The `token` is returned **only here**. `link` is the `BREAKUP_LINK_BASE` setting plus the token (local Docker development: `http://localhost:8081/breakup/`).

Errors: `409 NOT_LOCKED`.

### `GET /lock/breakup-requests/current`

The latest request on your **current** lock, from you or your partner, whatever its status:
```json
{ "request": { "id": "…", "status": "declined", "created_by_me": true, "expires_at": "…", "created_at": "…", "resolved_at": "…" } }
```
`request` is `null` when you are single or nobody has asked. `status` is one of `pending`, `expired` (computed), `agreed`, `declined`, `cancelled`, `superseded`.

### `POST /lock/breakup-requests/current/cancel`

Cancel your own open request. Response `200`: the request with `status: "cancelled"`. Errors: `409 NOT_LOCKED`, `409 NO_PENDING_BREAKUP_REQUEST`.

### `GET /breakups/{token}`

What the person who opened a breakup link sees:
```json
{
  "status": "pending",
  "sender": { "id": "…", "first_name": "Alice", "last_name": "Nguyen" },
  "expires_at": "…",
  "can_agree": true,
  "reason": null
}
```
When `can_agree` is false, `reason` says why, checked in this order:

| `reason` | Screen message |
| --- | --- |
| `own_link` | "This is your link. Send it to your partner." |
| `not_for_you` | "This link isn't for you." |
| `lock_ended` | "This lock has already ended." |
| `expired` | "This link has expired." |
| `closed` | "This link is no longer valid." |

Errors: `404 BREAKUP_LINK_NOT_FOUND`.

### `POST /breakups/{token}/agree`

End the lock together. Response `200`: the history entry (`ended_by: "both"`). Safe to repeat: agreeing again returns the same entry.

Errors: `404 BREAKUP_LINK_NOT_FOUND`, `403 BREAKUP_NOT_FOR_YOU`, `409 OWN_BREAKUP_LINK`, `409 LOCK_ALREADY_ENDED`, `410 BREAKUP_LINK_EXPIRED`, `409 BREAKUP_LINK_CLOSED`.

### `POST /breakups/{token}/decline`

Say no; the lock continues and the asker sees `declined`. Response `200`: `{ "status": "declined" }`. Same errors as agree.

### Account deletion: how it fits together

- `POST /me/deletion` schedules removal in 30 days. The user can still log in; `GET /me` returns `deletion` so the app shows "Your account will be deleted on …" with **Cancel deletion** (`DELETE /me/deletion`).
- There is no way to remove an account right away. `DELETE /me` ("Remove now") existed in v2 and v3 and was removed in Version 4 part 2: it now answers `405`.
- At the scheduled time the API removes the account by itself (a background task every `PURGE_INTERVAL_SECONDS`, default 1 hour; or by hand: `docker compose run --rm api python -m app.jobs.purge`).

**What removal deletes:** the user, their sessions, every invite they sent or answered, their breakup requests, and their side of every lock. Their ex keeps their own history entry, which now has `partner: null` ("a deleted account"). A lock whose two people are both deleted is removed entirely. The phone number can sign up again as a new account with an empty history.

### `GET /me` (deletion)

`deletion` is `null`, or while scheduled:
```json
"deletion": { "requested_at": "2026-12-13T10:00:00Z", "delete_after": "2027-01-12T10:00:00Z" }
```

### `POST /me/deletion`

Schedule deletion. In the same transaction:
- If you are locked, the lock ends **as a breakup by you** (your partner gets "Alice ended your lock.").
- Your open invite is cancelled.
- From now until you cancel, you can't send or accept invites (`409 DELETION_PENDING`; `GET /invites/{token}` reports `reason: "deletion_pending"`).

Response `200`: `{ "requested_at": "…", "delete_after": "…" }`. Calling it again keeps the original date.

### `DELETE /me/deletion`

Cancel the scheduled deletion. The account stays exactly as it is (an ended lock is not restored). Response `204`. Errors: `409 NO_DELETION_PENDING`.

### `DELETE /me` (removed)

Removed in Version 4 part 2: deleting always waits 30 days. Answers `405 Method Not Allowed`, and the account is not touched.


## Version 3

Spec: [versions/version3.md](../versions/version3.md). Phone codes: signup, verifying an existing account, forgot password.

| Method | Path | Auth | Status |
| --- | --- | --- | --- |
| POST | `/auth/signup/code` | no | Done |
| POST | `/auth/signup` (now needs `code`) | no | Done |
| POST | `/auth/password-reset/code` | no | Done |
| POST | `/auth/password-reset` | no | Done |
| POST | `/me/phone-verification/code` | yes | Done |
| POST | `/me/phone-verification` | yes | Done |
| GET | `/users/lookup` | yes | Done |

### Codes: how they work

Every flow is the same two steps: **ask for a code**, then **send it back** with the request it unlocks.

- **No real SMS yet.** Every code is the value of `VERIFICATION_FIXED_CODE` in the backend `.env`, and nothing is sent. Empty means codes are off (`503 VERIFICATION_UNAVAILABLE`). The server refuses to start with it set in production.
- Upper or lower case both work; spaces around the code are ignored.
- A code works for **10 minutes** and allows **5 wrong tries** (`400 INVALID_CODE` with `details.attempts_left`, then `400 TOO_MANY_ATTEMPTS`). Expired: `400 CODE_EXPIRED`.
- Another code can be asked for after **30 seconds** (`429 CODE_RECENTLY_SENT`, `details.retry_after`). The new code replaces the old one and the tries start over.
- A code works once, and only for the flow it was asked for (a reset code can't verify, and so on).

"Ask for a code" answers `200`:
```json
{ "expires_in": 600, "resend_in": 30 }
```
The app uses `resend_in` for the resend countdown.

### `POST /auth/signup/code`

Body: `{ "phone": "(415) 555-0100", "region": "US" }` (`region` optional). Sends a signup code. Nothing else is stored: the account is created by `POST /auth/signup` with the code.

Errors: `409 PHONE_TAKEN` (checked here so the app can say it before the code screen), `422 INVALID_PHONE`, `429 CODE_RECENTLY_SENT`, `503 VERIFICATION_UNAVAILABLE`.

If two people sign up with the same number at once, the first to send the code back gets the account; the other gets `409 PHONE_TAKEN`.

### `POST /auth/password-reset/code`

Body: `{ "phone": "...", "region": "US" }`. Always answers `200` with the same body, whether or not the number has an account (and asking again too soon also answers `200`, without sending). So this route can't be used to find out who is signed up.

Errors: `422 INVALID_PHONE`, `503 VERIFICATION_UNAVAILABLE`.

### `POST /auth/password-reset`

```json
{ "phone": "(415) 555-0100", "region": "US", "code": "<the code>", "new_password": "at least 8 chars" }
```
Sets the new password, **logs out every other session** (their refresh tokens stop working), marks the number verified, and logs in here. A pending account deletion is kept.

Response `200`: a [token pair](#token-pair).

Errors: `400 INVALID_CODE` (also for a number with no account, or an invalid number), `400 CODE_EXPIRED`, `400 TOO_MANY_ATTEMPTS`, `422 VALIDATION_ERROR` (password rules).

### Verifying an existing account

Accounts made before v3 have `phone_verified: false` in `GET /me`. Until they verify, every route answers `403 PHONE_NOT_VERIFIED`, except:
- `GET /me`, so the app knows to show "Verify your phone number";
- `POST /me/phone-verification/code` and `POST /me/phone-verification`;
- the `/auth/*` routes (logging out, refreshing).

Their lock (if any) is untouched.

### `GET /me` (Version 3 addition)

Adds `phone_verified` (boolean). New accounts are always `true`.

### `POST /me/phone-verification/code`

No body. Sends a code to your number. Errors: `409 PHONE_ALREADY_VERIFIED`, `429 CODE_RECENTLY_SENT`, `503 VERIFICATION_UNAVAILABLE`.

### `POST /me/phone-verification`

Body: `{ "code": "<the code>" }`. Response `204`; afterwards every route works. Calling it when already verified also answers `204`.

Errors: `400 INVALID_CODE`, `400 CODE_EXPIRED`, `400 TOO_MANY_ATTEMPTS`.

### `GET /users/lookup`

Look someone up by their full phone number: `GET /users/lookup?phone=%2B14155550100` (`region` optional, as in signup). Encode the number: a raw `+` in a URL means a space.

Response `200`:
```json
{
  "profile": {
    "first_name": "Bob",
    "last_name": "Tran",
    "status": "locked",
    "locked_since": "2026-12-01T10:00:00Z",
    "past_locks": [{ "lasted_days": 120 }, { "lasted_days": 14 }],
    "is_me": false,
    "joined_at": "2026-03-09T14:30:00Z",
    "leaving": false
  }
}
```
- `profile` is `null` when no account has this number.
- `past_locks`: ended locks, newest first, only how long each lasted (`0` = less than a day). **Never** the partner, who ended it, or when. The current lock is only `status` and `locked_since`.
- `is_me`: you looked up your own number ("This is what others see").
- `joined_at` (Version 4): when the account was made. The app words it ("Joined 12 days ago", or "Joined March 2026" from 60 days).
- `leaving` (Version 4): the account is scheduled for deletion; the app shows "Leaving Lock". The deletion date is not given out.
- Accounts with deletion pending are found; removed accounts are not. Locks with people who later deleted their account still count.
- Only verified users can search (`403 PHONE_NOT_VERIFIED`). Anyone can be found.
- **30 lookups per hour per user** (`LOOKUPS_PER_HOUR`), counted only for valid numbers. Then `429 TOO_MANY_LOOKUPS` with `details.retry_after`.

Errors: `422 INVALID_PHONE`, `429 TOO_MANY_LOOKUPS`, `403 PHONE_NOT_VERIFIED`.

## Version 4

Spec: [versions/version4.md](../versions/version4.md). Part 1: push notifications. Part 2: harder to hide (no `DELETE /me` any more; `GET /users/lookup` adds `joined_at` and `leaving`). Part 3: profile photos and the partner photo.

| Method | Path | Auth | Status |
| --- | --- | --- | --- |
| PUT | `/me/push-token` | yes | Done |
| POST | `/auth/logout` (now takes `push_token`) | no | Done |
| PUT | `/me/photo` | yes | Done |
| DELETE | `/me/photo` | yes | Done |
| PUT | `/me/photo-sharing` | yes | Done |
| GET | `/photos/{key}?expires=…&sig=…` | no (signed link) | Done |
| POST | `/photos/{key}/reports` | yes | Done |

### `PUT /me/push-token`

Body: `{ "token": "ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]" }` (`ExpoPushToken[...]` works too; at most 200 characters). Response `204`.

This phone gets the account's notifications from now on. The app sends it every time it starts with notifications allowed: repeating is safe. If another account registered the same phone before, it moves to this account. Unverified accounts can register (they just have nothing to be told yet).

Errors: `422` for anything that isn't an Expo push token.

To stop: `POST /auth/logout` with `push_token`. Resetting the password stops every phone of the account.

### Notifications

Sent through Expo's push service after the change is saved. Each message:

```json
{ "to": "ExponentPushToken[...]", "title": "You're locked in 🔒", "body": "Bob accepted your invite.",
  "data": { "type": "invite_accepted" }, "sound": "default" }
```

| `data.type` | Sent to | When |
| --- | --- | --- |
| `invite_accepted` | the sender | `POST /invites/{token}/accept` (the first time) |
| `invite_declined` | the sender | `POST /invites/{token}/decline` (the first time) |
| `lock_ended` | the partner | `POST /lock/end`, or `POST /me/deletion` while locked |
| `breakup_requested` | the partner | `POST /lock/breakup-requests` |
| `breakup_agreed` | the one who asked | `POST /breakups/{token}/agree` (the first time) |
| `breakup_declined` | the one who asked | `POST /breakups/{token}/decline` (the first time) |
| `deletion_soon` | the account | the clean-up job, once, 3 days before `delete_after` |

`data` never holds more than `type`: the app refreshes and shows the real state. Repeats, failed requests and the losing side of a race send nothing. A failing push service never fails the request.

Settings: `PUSH_ENABLED` (default true), `EXPO_ACCESS_TOKEN` (only if the Expo project requires it), `PUSH_MAX_PHONES` (10), `DELETION_REMINDER_DAYS` (3).

### Photos: how they fit together

- **Links.** Every `photo_url` is a relative, signed link: `/photos/<key>?expires=<unix time>&sig=<signature>`. Add the API address in front. It works without logging in (an image view can't send a token) and stops working after `PHOTO_LINK_SECONDS` (600) plus up to 5 minutes; the time is rounded so the same link comes back for a while and the image stays cached. Ask for the profile again to get a fresh one.
- **Whose face.** `GET /me` has your own `photo_url` and `share_photo`. While locked, `lock.partner.photo_url` is your partner's photo, null if they have none or don't share it (show their initials with a heart). `GET /users/lookup` gives the face to show in `photo_url`: single → their own photo; locked → their partner's photo if the partner shares it, else null (show a heart). `photo_is_own` tells which. Never the partner's name.
- All photo routes except `GET /photos/{key}` need a verified account (`403 PHONE_NOT_VERIFIED`).

### `PUT /me/photo`

Body: the image file itself (not a form), with `Content-Type: image/jpeg`, `image/png` or `image/heic`. The server looks at the bytes, not the header. JPEG, PNG or HEIC, up to `PHOTO_MAX_BYTES` (5 MB).

The photo is turned upright, shrunk to at most `PHOTO_MAX_SIDE` (1024) pixels, see-through parts are made white, and it is saved again as JPEG **without any hidden data** (EXIF, including GPS location). Replaces the old photo; the old file is deleted.

Response `200`: `{ "photo_url": "/photos/…" }`.

Errors: `422 INVALID_PHOTO` (not a JPEG/PNG/HEIC photo, damaged, or a tiny file that unpacks into a huge image), `413 PHOTO_TOO_BIG`, `429 TOO_MANY_PHOTO_UPLOADS` (more than `PHOTO_UPLOADS_PER_HOUR`, 10, in the last hour).

### `DELETE /me/photo`

Remove your photo; initials are shown again. Response `204`, also when there was no photo.

### `PUT /me/photo-sharing`

Body: `{ "share": false }`. Response `204`. Works at once, also in the middle of a lock: your partner's profile and lookups stop showing your face. Your own profile keeps your photo.

### `GET /photos/{key}?expires=…&sig=…`

The photo as `image/jpeg`, with `Cache-Control: private`. Errors: `404 PHOTO_NOT_FOUND` (wrong signature, or the photo was replaced or removed), `410 PHOTO_LINK_EXPIRED`, `422` (missing or malformed parts).

### `POST /photos/{key}/reports`

Body: `{ "reason": "nudity" | "not_a_person" | "offensive" | "other" }`. Response `204`. Saved for review; the photo stays up. Reporting the same photo again counts once. `{key}` is the part of the link after `/photos/`.

Errors: `404 PHOTO_NOT_FOUND`, `409 OWN_PHOTO`, `422` for an unknown reason.

## Version 5

Spec: [versions/version5.md](../versions/version5.md). "Together": Right now, Our list, wishlists. Everything about the couple answers `409 NOT_LOCKED` without a lock; your own wishlist works any time. All routes need a verified account.

| Method | Path | Auth | Status |
| --- | --- | --- | --- |
| PUT | `/lock/mood` | yes | Done |
| DELETE | `/lock/mood` | yes | Done |
| GET | `/lock/plans` | yes | Done |
| POST | `/lock/plans` | yes | Done |
| PATCH | `/lock/plans/{id}` | yes | Done |
| DELETE | `/lock/plans/{id}` | yes | Done |
| GET | `/wishlist` | yes | Done |
| POST | `/wishlist` | yes | Done |
| PATCH | `/wishlist/{id}` | yes | Done |
| DELETE | `/wishlist/{id}` | yes | Done |
| PUT | `/wishlist/{id}/photo` | yes | Done |
| DELETE | `/wishlist/{id}/photo` | yes | Done |
| GET | `/lock/partner-wishlist` | yes | Done |
| PUT | `/lock/partner-wishlist/{id}/claim` | yes | Done |
| DELETE | `/lock/partner-wishlist/{id}/claim` | yes | Done |

### Right now

`PUT /lock/mood` with `{ "mood": "gaming", "note": "finally beat level 7" }`. `mood` is one of `gaming, coffee, working, studying, working_out, cooking, eating, on_the_road, travelling, shopping, watching, music, sleeping, self_care, out_with_friends, missing_you, happy, chill, tired, stressed, sick, need_a_hug, excited` (emoji and labels: `app/core/together.py`). `note` is optional, up to 60 characters. Response `200`: `{ "mood", "note", "set_at" }`.

`GET /me` → `lock.my_mood` and `lock.partner_mood` (same shape, or null). A status older than `MOOD_FADES_AFTER_HOURS` (12) is null. The partner gets a notification ("Bob: 🎮 Gaming" / the note) at most every `MOOD_NOTIFY_EVERY_MINUTES` (10). `DELETE /lock/mood` clears it quietly (`204`). Statuses belong to the lock: a new lock starts with none.

### Our list

A plan: `{ "id", "title", "kind", "added_by": "me" | "partner" | null, "created_at", "done_at", "done_by": "me" | "partner" | null }`. `kind`: `food, trip, watch, outdoors, make, event, other`. `added_by` is null when that account was deleted.

- `GET /lock/plans` → `{ "plans": [...] }`: open plans newest first, then done ones.
- `POST /lock/plans` `{ "title", "kind" }` → `201`. Title 1–80 characters. At most `MAX_PLANS` (200): `409 TOO_MANY_PLANS`. The partner is notified ("Alice added a plan 📝").
- `PATCH /lock/plans/{id}`: any of `title`, `kind`, `done`. `done: true` ticks it off once (a second tick changes nothing) and notifies the partner ("Bob ticked off a plan 🎉"); `done: false` brings it back.
- `DELETE /lock/plans/{id}` → `204`.
- Another couple's plan, or a deleted one: `404 PLAN_NOT_FOUND`. Both people's rows are locked while changing the list, so simultaneous taps happen one after the other.

### Wishlists

A wish: `{ "id", "title", "link", "price", "note", "starred", "photo_url", "received_at", "created_at" }`. Your partner's view adds `claimed_by_me`. Order: starred first, then newest; received ones last.

- `GET /wishlist`: your own. **Never** says whether your partner claimed anything.
- `POST /wishlist` `{ "title", "link"?, "price"?, "note"?, "starred"? }` → `201`. Title 1–80, price up to 20, note up to 200, link an `http`/`https` address up to 500 characters (`422` otherwise). At most `MAX_WISHES` (100): `409 TOO_MANY_WISHES`. If you're locked, your partner is notified ("Bob added a wish 🎁").
- `PATCH /wishlist/{id}`: only the fields sent change; `null` clears `link`, `price` or `note`. `received: true` is "Got it 🎉".
- `DELETE /wishlist/{id}` → `204` (its photo file is deleted).
- `PUT /wishlist/{id}/photo`: the image file as the body, cleaned like `PUT /me/photo`. Its own hourly limit, `WISH_PHOTO_UPLOADS_PER_HOUR` (30). `DELETE /wishlist/{id}/photo` removes it. Both return the wish.
- Someone else's wish, or a deleted one: `404 WISH_NOT_FOUND`.
- `GET /lock/partner-wishlist` → `{ "wishes": [...] }` with `claimed_by_me`.
- `PUT /lock/partner-wishlist/{id}/claim` ("I'll get this 🎁") / `DELETE …/claim` → `204`. Only you see it. A claim counts only during the lock it was made in.

