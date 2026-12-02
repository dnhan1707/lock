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
| POST | `/invites` | yes | Planned |
| GET | `/invites/current` | yes | Planned |
| POST | `/invites/current/cancel` | yes | Planned |
| GET | `/invites/{token}` | yes | Planned |
| POST | `/invites/{token}/accept` | yes | Planned |
| POST | `/invites/{token}/decline` | yes | Planned |
| POST | `/dev/unlock` | yes | Planned (dev only) |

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

### Token pair

Returned by signup, login, and refresh:
```json
{ "access_token": "eyJ...", "refresh_token": "Xk3...", "token_type": "bearer", "expires_in": 900 }
```
