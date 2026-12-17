# What database:
- Postgres + SQLAlchemy

Conventions: PostgreSQL 17, SQLAlchemy 2 async models in `app/db/models/`, migrations with Alembic (see the backend README).

- Primary keys are `uuid` with `DEFAULT gen_random_uuid()`.
- Timestamps are `timestamptz`, stored in UTC.
- Enums are `text` with a `CHECK` constraint (easier to migrate than native Postgres enums).
- Secrets (passwords, tokens) are stored only as hashes, never in plain text.

# Schema design

Status: **design only**. Each version ships its own Alembic migration.

# Version 1

User flow: [versions/version1.md](../versions/version1.md).

```mermaid
erDiagram
    users ||--o{ refresh_tokens : has
    users ||--o{ invites : sends
    users ||--o{ relationship_members : "member of"
    relationships ||--|{ relationship_members : has
    invites }o--o| relationships : "accepted into"
```

## `users`

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid PK | |
| `phone` | text, not null, **unique** | Normalized E.164 (`+14155550100`) before saving, so different formats map to one account. |
| `password_hash` | text, not null | argon2 (or bcrypt). Never the plain password. |
| `first_name` | text, not null | |
| `last_name` | text, not null | |
| `phone_verified_at` | timestamptz, null | Null in v1 and v2. From v3, set when the user enters a phone code (signup, verifying, or password reset). Null = must verify before using the app. |
| `created_at`, `updated_at` | timestamptz, not null | |

There is **no `is_locked_with` column**. "Who am I locked with" comes from `relationship_members` (see below), for two reasons:
- A pointer on each user has to be written on both rows and can drift (A points to B, B points to nobody).
- It keeps no history. When unlocking exists, we want to know who was locked with whom and when.

## `refresh_tokens`

Needed for login sessions (short JWT access token + longer refresh token).

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid PK | |
| `user_id` | uuid FK to `users`, not null | |
| `token_hash` | bytea, not null, unique | SHA-256 of the random token. |
| `expires_at` | timestamptz, not null | For example 30 days. |
| `revoked_at` | timestamptz, null | Set on logout or rotation. |
| `created_at` | timestamptz, not null | |

Index: `(user_id)`.

## `invites`

One row per invite link.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid PK | |
| `sender_id` | uuid FK to `users`, not null | User A. |
| `token_hash` | bytea, not null, **unique** | SHA-256 of the random token in the link. The link itself is not stored. It is built once (`projectlock://invite/<token>`), returned to A, and never shown again. |
| `status` | text, not null | `pending`, `accepted`, `declined`, `cancelled`, `superseded`. Default `pending`. |
| `expires_at` | timestamptz, not null | `created_at + 24 hours`. This is the TTL. |
| `responder_id` | uuid FK to `users`, null | Who accepted or declined (B). |
| `relationship_id` | uuid FK to `relationships`, null | Set when accepted. |
| `created_at` | timestamptz, not null | |
| `resolved_at` | timestamptz, null | When the status left `pending`. |

Constraints and indexes:
- `CHECK (status IN ('pending','accepted','declined','cancelled','superseded'))`.
- `CHECK (status = 'pending' OR resolved_at IS NOT NULL)`.
- `CHECK (status <> 'accepted' OR (responder_id IS NOT NULL AND relationship_id IS NOT NULL))`.
- `CHECK (responder_id IS NULL OR responder_id <> sender_id)`: you cannot accept your own invite.
- Partial `UNIQUE (sender_id) WHERE status = 'pending'`: at most one open invite per sender. Creating a new invite cancels the old one in the same transaction.

**Expired is not a stored status.** An invite is expired when `status = 'pending' AND expires_at < now()`. The API reports it as `expired`. No background job is needed, and there is no window where the row says `pending` but the invite is really dead.

## `relationships`

One row per lock.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid PK | |
| `status` | text, not null | `active` or `ended`. |
| `locked_at` | timestamptz, not null | Shown on the Locked screen ("Locked for N days"). |
| `ended_at` | timestamptz, null | |
| `created_at` | timestamptz, not null | |

Constraint: `CHECK ((status = 'active') = (ended_at IS NULL))`.

## `relationship_members`

Two rows per relationship, one for each person. This table is what guarantees **one active lock per user**.

| Column | Type | Notes |
| --- | --- | --- |
| `relationship_id` | uuid FK to `relationships`, not null | |
| `user_id` | uuid FK to `users`, not null | |
| `active` | boolean, not null | Copy of `relationships.status = 'active'`, so the index below can use it. |

Constraints and indexes:
- `PRIMARY KEY (relationship_id, user_id)`.
- **Partial `UNIQUE (user_id) WHERE active`**: a user can be in only one active lock. If two accepts race, the second insert fails here even if the app check missed it.

## Derived state (computed, not stored)

| State | How |
| --- | --- |
| Locked | A `relationship_members` row with `user_id = me AND active`. |
| My partner | The other member of that relationship. |
| Single | Not locked. |
| Invite expired | `status = 'pending' AND expires_at < now()`. |

## The accept transaction

When B accepts invite I from A, in one transaction:
1. Load the invite by `token_hash` and lock it (`SELECT ... FOR UPDATE`). It must be `pending` and not expired, and B must not be A.
2. Lock A's and B's `users` rows in a fixed order (by `id`) to avoid deadlocks.
3. Check neither has an active `relationship_members` row. If one does, return "already locked".
4. Insert `relationships` and two `relationship_members` rows (`active = true`).
5. Set the invite to `accepted` with `responder_id = B`, `relationship_id`, and `resolved_at`.
6. Set every other `pending` invite sent by A or B to `superseded`.
7. Commit.

The partial unique index on `relationship_members` is the safety net if anything above is ever wrong.

# Version 2

Spec: [versions/version2.md](../versions/version2.md). Migration `b225543dc815_v2_breakups`.

## `relationships`: new columns

| Column | Type | Notes |
| --- | --- | --- |
| `end_reason` | text, null | `solo` (one person ended it) or `together` (both agreed). Null while active. |
| `ended_by` | uuid FK to `users`, null | Who ended it, for `solo`. Null for `together`. |

Constraints: `CHECK (end_reason IN ('solo', 'together'))` and `CHECK ((status = 'active') = (end_reason IS NULL))`. Locks ended before v2 (dev unlock) were backfilled as `solo` with an unknown `ended_by`.

## `relationship_members`: new column

| Column | Type | Notes |
| --- | --- | --- |
| `end_seen_at` | timestamptz, null | When this person was shown that the lock ended. Set at once for whoever ended it (and whoever agreed to end it together); null for the other person until the app shows "Alice ended your lock." |

## `breakup_requests`

"End it together" links. Built like `invites`.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid PK | |
| `relationship_id` | uuid FK to `relationships`, not null | The lock to end. Only its other member can answer. |
| `sender_id` | uuid FK to `users`, not null | Who asked. |
| `token_hash` | bytea, unique, not null | SHA-256 of the token in the link. The token itself is never stored. |
| `status` | text, not null | `pending`, `agreed`, `declined`, `cancelled`, `superseded`. |
| `expires_at` | timestamptz, not null | `created_at` + 24 h. "Expired" is computed, like invites. |
| `created_at` | timestamptz, not null | |
| `resolved_at` | timestamptz, null | Set when it leaves `pending`. |

Constraints and indexes: `CHECK (status IN (...))`, `CHECK (status = 'pending' OR resolved_at IS NOT NULL)`, **partial `UNIQUE (relationship_id) WHERE status = 'pending'`** (one open request per lock), index on `relationship_id`.

## Ending a lock

Alone (`POST /lock/end`) or together (`POST /breakups/{token}/agree`), in one transaction:
1. Lock both people's `users` rows in `id` order (same rule as accepting an invite), then the breakup request row if any.
2. Re-check under the locks: the lock is still active (and, for together, the request is still `pending` and not expired). If the partner ended it a moment earlier, return `NOT_LOCKED` / `LOCK_ALREADY_ENDED`.
3. Set the relationship to `ended` with `ended_at`, `end_reason`, `ended_by`; set both members `active = false`; set `end_seen_at` for the person who did it.
4. Set every `pending` breakup request on that lock to `superseded` (or `agreed` for the one just used).
5. Commit.

Both people's locks are taken first, so two breakups (or a breakup and an agree) on the same lock run one after the other: exactly one of them ends it.

## `users`: deletion columns

Migration `521d4ab7a4ad_v2_account_deletion`.

| Column | Type | Notes |
| --- | --- | --- |
| `deletion_requested_at` | timestamptz, null | When the user asked to delete their account. |
| `delete_after` | timestamptz, null, indexed | When the account is removed: `deletion_requested_at` + 30 days. Null = not scheduled. |

Constraint: `CHECK ((deletion_requested_at IS NULL) = (delete_after IS NULL))`.

## Removing an account

The background clean-up, for every user with `delete_after <= now()`, in one transaction per account (since Version 4 there is no "Remove now"):
1. Lock the user's row and, if locked, their partner's (sorted by `id`, same rule as everywhere). Re-check under the locks: skip if the deletion was cancelled or the account is already gone.
2. If the user is locked, end the lock as a breakup by them (see "Ending a lock").
3. Delete their `refresh_tokens`, every `invites` row they sent or answered, and the `breakup_requests` they sent.
4. Set `relationships.ended_by` to null where it was them (their ex still sees "ended the lock with you", without a name).
5. Delete their `relationship_members` rows. Delete any `relationships` row with no members left (and its invites and breakup requests).
6. Delete any `phone_codes` for their number (v3), then the `users` row. The phone number is free again. Their `push_tokens`, `photo_uploads` and `photo_reports` (by or about them) (v4) go with it (`ON DELETE CASCADE`).
7. After the commit, delete their photo file (v4). A file can't be rolled back, so it goes only once the database change is saved.

# Version 3

Spec: [versions/version3.md](../versions/version3.md). Migration `7da264b0cfd6_v3_phone_codes`.

## `phone_codes`

A code waiting to be entered. Not linked to `users`: a signup code exists before the user does.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid PK | |
| `phone` | text, not null | E.164. |
| `purpose` | text, not null | `signup`, `verify` (existing account), or `reset` (forgot password). CHECK. |
| `code_hash` | bytea, not null | SHA-256 of the code (upper-cased, trimmed). Never the code itself. |
| `attempts` | int, not null, default 0 | Wrong tries so far. At `VERIFICATION_MAX_ATTEMPTS` (5) the code stops working. |
| `expires_at` | timestamptz, not null | `sent_at` + 10 minutes. |
| `sent_at` | timestamptz, not null | When the code was sent. Another one can be asked for 30 seconds later. |

Constraint: **unique `(phone, purpose)`**. Asking for a code is one `INSERT ... ON CONFLICT DO UPDATE ... WHERE sent_at <= now - 30s`: it replaces the old code only after the wait, so two requests at the same moment send one code. A used code's row is deleted.

**Checking a code** locks the row (`FOR UPDATE`), so simultaneous guesses are counted one at a time and can't go past the limit. A wrong try is committed even though the request fails. Password reset and verifying lock the `users` row first, as everywhere else.

**No real SMS yet.** Every code is `VERIFICATION_FIXED_CODE` from `.env`; nothing is sent. Real SMS replaces `app/services/sms.py` only.

## `phone_lookups`

Migration `a6a83f352e77_v3_phone_lookups`. One row per "look someone up", only to enforce **30 per user per hour**.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid PK | |
| `searcher_id` | uuid FK → users, not null | Who searched. **Which number was searched is not stored.** |
| `created_at` | timestamptz, not null | |

Index `(searcher_id, created_at)`. A search locks the searcher's `users` row, counts their rows from the last hour, then inserts one, so simultaneous searches can't pass the limit. Rows older than a day are deleted by the clean-up job; a removed account's rows go with it.

The lookup itself reads `users` and the history (`relationships` + `relationship_members`), and returns only status, the current lock's start, and the length of each ended lock.

# Version 4

Spec: [versions/version4.md](../versions/version4.md). Migration `bf0a15f8c957_v4_push_tokens`.

## `push_tokens`

A phone that gets push notifications for an account.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid PK | |
| `user_id` | uuid FK → users, not null, `ON DELETE CASCADE` | Indexed. |
| `token` | text, not null, **unique** | The phone's Expo push token (`ExponentPushToken[...]`). |
| `created_at` | timestamptz, not null | |
| `updated_at` | timestamptz, not null | Last time the app sent it (`clock_timestamp()`, so the order is exact). |

- **One phone, one account.** Registering is `INSERT ... ON CONFLICT (token) DO UPDATE SET user_id = ...`: a phone someone else used moves to the account that registered it last. It locks the `users` row first, so it can't interleave with removing the account.
- **At most `PUSH_MAX_PHONES` (10) per account**: after registering, rows beyond the newest 10 are deleted.
- Deleted when: the phone logs out (`POST /auth/logout` with `push_token`), the password is reset (all of the account's), the account is removed (cascade), or Expo answers `DeviceNotRegistered` for it.

## `users`: new column

| Column | Type | Notes |
| --- | --- | --- |
| `deletion_reminded_at` | timestamptz, null | When "Your account will be deleted in 3 days" was sent. Cleared by cancelling the deletion. |

The clean-up job reminds each account whose `delete_after` is within `DELETION_REMINDER_DAYS` (3) and not yet reminded, one transaction per account, re-checking under the `users` row lock, like the purge.

## Sending notifications

Nothing is stored about the messages themselves. A service that changes something queues the message on its database session (`app/services/push.py`); a SQLAlchemy `after_commit` hook sends the queue in the background once the transaction commits, and `after_rollback` drops it. So a failed or losing transaction (for example the second of two simultaneous accepts) never notifies anyone.

## Profile photos (part 3)

Migration `97ceff9086c6_v4_photos`.

### `users`: new columns

| Column | Type | Notes |
| --- | --- | --- |
| `photo_key` | text, null, unique | The photo file's name in the photo store (24 random URL-safe characters + `.jpg`). Null = no photo. A new upload gets a new key; the old file is deleted after the commit. |
| `share_photo` | boolean, default true | "Show my photo on my partner's profile". |

### `photo_uploads`

One row per upload, only to allow `PHOTO_UPLOADS_PER_HOUR` (10). Rows older than a day are deleted by the clean-up job. `user_id` → `users` (`ON DELETE CASCADE`); index on `(user_id, created_at)`. The count is read while holding the user's row lock, so simultaneous uploads count one at a time.

### `photo_reports`

| Column | Type | Notes |
| --- | --- | --- |
| `reporter_id` | uuid → users, cascade | Who reported. |
| `owner_id` | uuid → users, cascade, indexed | Whose photo it was. |
| `photo_key` | text | Which photo (a later photo is a different key). |
| `reason` | text | `nudity`, `not_a_person`, `offensive` or `other`. |
| `created_at` | timestamptz | |

Unique `(reporter_id, photo_key)`: reporting the same photo twice counts once (`ON CONFLICT DO NOTHING`). Nothing reads reports yet; they are kept for review.

### The files

Not in the database. `app/services/photo_store.py` saves them where `PHOTO_STORE` says. `local` (the default): `PHOTO_DIR` (`/data/photos`, a Docker volume named `photos`), writing to a temporary file and renaming it so nobody reads half a photo. `s3`: the private bucket `S3_BUCKET`, as objects named `S3_PREFIX` + key (`photos/<key>.jpg`). Either way the row only holds the key, and the app reads photos through the server's signed links. Tests keep them in memory.

# Version 5

Spec: [versions/version5.md](../versions/version5.md). Migration `bda3aeb08fd3_v5_together`.

## `relationship_members`: "Right now"

| Column | Type | Notes |
| --- | --- | --- |
| `mood` | text, null | One of the keys in `app/core/together.py`. |
| `mood_note` | text, null | Up to 60 characters. |
| `mood_set_at` | timestamptz, null | Shown for 12 hours. |
| `mood_notified_at` | timestamptz, null | Last notification to the partner (at most one per 10 minutes). |

On the member row, so a status belongs to one person in one lock and disappears with it. Changed while holding the person's `users` row lock.

## `plans` ("Our list")

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid | |
| `relationship_id` | uuid → relationships, `ON DELETE CASCADE`, indexed | The lock it belongs to. |
| `title`, `kind` | text | |
| `added_by`, `done_by` | uuid → users, null, `ON DELETE SET NULL` | Null = deleted account. |
| `done_at` | timestamptz, null | |
| `created_at` | timestamptz | |

Changes take both people's `users` row locks (`breakups._lock_couple`), which also re-checks the lock is still active.

## `wishes`

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid | |
| `user_id` | uuid → users, `ON DELETE CASCADE`, indexed | The owner. Wishes belong to the person, not the lock. |
| `title`, `link`, `price`, `note` | text (link, price, note null) | |
| `starred` | boolean, default false | |
| `photo_key` | text, null, unique | File in the photo store, like `users.photo_key`. |
| `received_at` | timestamptz, null | "Got it". |
| `claimed_in` | uuid → relationships, null, `ON DELETE SET NULL` | "I'll get this": the lock it was claimed in. It counts only while that lock is the claimer's active one, so the claim is forgotten when the lock ends. Never shown to the owner. |
| `created_at` | timestamptz | |

`photo_uploads` gets `kind` (`profile` or `wish`, default `profile`): each kind has its own hourly limit. Removing an account also deletes its wish photo files after the commit.

## Not built yet (comes later)

- Real SMS sending (the very last step before release).
- ID verification and the optional "Verified Lock".
- Certificates, vault, presence, breach events, ledger, purchases.
