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
| `NOT_LOCKED` | 409 | `/dev/unlock` was called by someone who is single. |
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

Create an account and log in.

Request:
```json
{ "phone": "(415) 555-0100", "region": "US", "password": "at least 8 chars", "first_name": "Alice", "last_name": "Nguyen" }
```
- `region` is optional (default `US`). Ignored when `phone` starts with `+`.
- `password`: 8 to 128 characters.
- `first_name`, `last_name`: 1 to 50 characters, surrounding spaces are trimmed.

Response `201`: a [token pair](#token-pair).

Errors: `409 PHONE_TAKEN`, `422 INVALID_PHONE`, `422 VALIDATION_ERROR`.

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
{ "refresh_token": "..." }
```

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

End your current lock so the flow can be tested again. Both people become single; the old lock stays in the database as history. Answers `404 NOT_FOUND` when `APP_ENV=production`.

Response `204`, no body. Errors: `409 NOT_LOCKED`.

### Token pair

Returned by signup, login, and refresh:
```json
{ "access_token": "eyJ...", "refresh_token": "Xk3...", "token_type": "bearer", "expires_in": 900 }
```
