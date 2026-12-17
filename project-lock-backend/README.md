# Project Lock Backend

FastAPI + SQLAlchemy (async) + PostgreSQL + Alembic, run with Docker.

## Prerequisites

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (includes Docker Compose), and it must be running.
- Git.

You do not need Python or PostgreSQL installed on your machine to run the backend with Docker.

## Quick start (Docker)

```bash
cd project-lock-backend

# 1. Create your local env file (never commit it), then set VERIFICATION_FIXED_CODE in it
#    (ask the project owner for the value; see "Phone codes" below)
cp .env.example .env          # Windows PowerShell: Copy-Item .env.example .env

# 2. Build and start the database, migrations, and API
docker compose up --build

# 3. In another terminal, seed sample data (optional)
docker compose run --rm api python -m seeds
```

Once it is running:

| What              | URL                                  |
| ----------------- | ------------------------------------ |
| API               | http://localhost:8000                |
| Health check      | http://localhost:8000/health         |
| Interactive docs  | http://localhost:8000/docs           |
| PostgreSQL        | `localhost:5432` (user/db from `.env`) |

`/health` returns `{"status": "ok", "database": "ok"}` when the API can reach the database. It returns `503` otherwise.

Stop everything with `docker compose down`. To wipe the database volume and start fresh, run `docker compose down -v`.

## What happens on `docker compose up`

1. `db` starts PostgreSQL 17 and waits until it is healthy.
2. `migrate` runs `alembic upgrade head` and exits. If it fails, the API does not start.
3. `api` starts uvicorn with `--reload`, so code changes apply without a rebuild.
4. Inside the API, a background task removes accounts whose scheduled deletion date has passed (and forgets lookup records older than a day), every `PURGE_INTERVAL_SECONDS` (default 1 hour; `0` turns it off). To run it once by hand: `docker compose run --rm api python -m app.jobs.purge`.

## Phone codes (no real SMS yet)

Signup, verifying an account and "forgot password" ask for a code sent by SMS. Real SMS is not built yet: every code is the value of `VERIFICATION_FIXED_CODE` in `.env`, and nothing is sent. If it is empty, asking for a code answers `503 VERIFICATION_UNAVAILABLE`. After changing it, restart: `docker compose up -d`.

The API refuses to start with `VERIFICATION_FIXED_CODE` set when `APP_ENV=production`: a fixed code would let anyone sign up with any number and reset anyone's password. Tests use their own code and ignore `.env`.

## Push notifications

The API sends push notifications (invite accepted, lock ended, ...) through Expo's push service, which passes them on to Apple and Google. Phones register with `PUT /me/push-token`. Nothing is sent to phones that never registered, so local development only sends anything once a development build of the app runs on a real phone.

Sending happens in the background after each change is saved; a failure is logged and never fails the request. `PUSH_ENABLED=false` in `.env` turns it off. Tests never send anything: they replace the sender with a fake (`expo` fixture in `tests/conftest.py`).

## Profile photos

Photos are saved in `/data/photos` inside the `api` container, on a Docker volume named `photos`, so they survive restarts. `docker compose down -v` deletes them together with the database. The app gets photos through signed links that expire after about 10 minutes (`GET /photos/...`). Tests keep photos in memory (`photo_store` fixture); see `app/services/photo_store.py`.

**Photos in Amazon S3.** Set these in `.env`, then `docker compose up -d --build`:

```
PHOTO_STORE=s3
S3_BUCKET=your-bucket
S3_REGION=us-east-1
AWS_ACCESS_KEY_ID=...
AWS_SECRET_ACCESS_KEY=...
```

- Keep the bucket **private** ("Block all public access" on). The app never talks to S3: the server reads the photo and serves it through the same signed links.
- Files are named `photos/<key>.jpg` (`S3_PREFIX`).
- The key's IAM user needs only this policy (replace `BUCKET`). `s3:ListBucket` lets S3 answer "not found" instead of "access denied" for a missing photo:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    { "Effect": "Allow", "Action": ["s3:PutObject", "s3:GetObject", "s3:DeleteObject"], "Resource": "arn:aws:s3:::BUCKET/photos/*" },
    { "Effect": "Allow", "Action": "s3:ListBucket", "Resource": "arn:aws:s3:::BUCKET" }
  ]
}
```

- Switching stores doesn't copy photos: ones saved before the switch show as initials until they are uploaded again (or run `python -m seeds.demo`).
- Tests use a pretend S3 (moto) and never touch the real bucket.

## Database migrations (Alembic)

Schema changes are made with migrations. Do not create or alter tables by hand.

### Adding or changing a model

1. Add or edit the model in `app/db/models/` (one module per model or group of related models).
2. Import the module in [app/db/models/__init__.py](app/db/models/__init__.py). Alembic only sees models that are imported there.
3. Generate a migration. Review the generated file in `alembic/versions/`, because autogenerate does not catch everything (for example, renamed columns).

   ```bash
   docker compose run --rm api alembic revision --autogenerate -m "describe the change"
   ```

4. Apply it:

   ```bash
   docker compose run --rm api alembic upgrade head
   ```

Other useful commands:

```bash
docker compose run --rm api alembic current     # show the revision the database is on
docker compose run --rm api alembic history     # list all revisions
docker compose run --rm api alembic downgrade -1  # undo the last migration
```

Commit the migration files in `alembic/versions/` together with the model changes.

## Demo accounts (trying the app by hand)

```bash
docker compose exec api python -m seeds.demo
```

Creates 10 accounts, phones (415) 555-0101 to 0110, all with password `lockdemo123`, one per case: a locked couple with photos, statuses, Our list and wishlists; a breakup the other person hasn't seen yet; a never-locked account; a couple with a pending "end together" request (photo sharing off); a pending account deletion; an open invite; an old breakup ended together. It prints which is which, with the invite and breakup links.

Every run **starts over**: it removes those 10 accounts (with the real removal code) and builds them again. Run it again when statuses have faded (12 h) or links expired (24 h). Development only.

## Seeding data

Seeders insert sample or required reference data so everyone's local database matches.

```bash
docker compose run --rm api python -m seeds
```

- Seeders live in `seeds/seeders/`. Each is a subclass of `Seeder` (see [seeds/base.py](seeds/base.py)).
- Register each seeder in the `SEEDERS` list in [seeds/seeders/__init__.py](seeds/seeders/__init__.py), with parents before children.
- `run()` must be **idempotent**: running the seed command twice must not duplicate rows. Check whether the row exists, or use an upsert.
- All seeders run in one transaction. If one fails, nothing is written.
- Seeding is refused when `APP_ENV=production`.

Example seeder:

```python
# seeds/seeders/users.py
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models.user import User  # your model
from seeds.base import Seeder


class UserSeeder(Seeder):
    async def run(self, session: AsyncSession) -> None:
        existing = await session.scalar(select(User).where(User.email == "demo@example.com"))
        if existing is None:
            session.add(User(email="demo@example.com"))
```

Then add `UserSeeder` to `SEEDERS` in `seeds/seeders/__init__.py`.

## Running tests

```bash
docker compose run --rm api pytest            # everything
docker compose run --rm api pytest -q tests/api/test_login.py   # one file
docker compose run --rm api pytest -k refresh  # tests whose name contains "refresh"
```

- Tests use a separate database, `lock_test`, on the same Postgres. It is dropped and rebuilt from the migrations at the start of every run (including a downgrade and upgrade, so a broken `downgrade()` fails the run). Your development data in `lock` is never touched.
- Every table is emptied before each test that uses the database, so tests do not depend on each other.
- Test tools live in `requirements-dev.txt`. They are installed in the Docker image because `docker-compose.yml` builds with `INSTALL_DEV=true`. If `pytest` is "not found", rebuild: `docker compose build`.
- Layout: `tests/unit` (pure functions, no database), `tests/api` (endpoints, called in-process with `httpx`), `tests/concurrency` (requests fired at the same moment).
- Shared fixtures are in `tests/conftest.py`: `client` (calls the API), `db` (a database session to set up or check rows), `signup` (creates a user and returns its tokens).

## Running without Docker (optional)

Use this if you want to run Python directly on your machine. Python 3.13 is recommended.

```bash
python -m venv .venv
.venv\Scripts\activate            # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt

docker compose up -d db           # only the database runs in Docker
alembic upgrade head
uvicorn app.main:app --reload
python -m seeds
```

Run these from `project-lock-backend/`. Local runs read `DATABASE_URL` from `.env`.

## Project structure

```
project-lock-backend/
├── app/                      # FastAPI application
│   ├── main.py               # app instance and lifespan hooks
│   ├── api/                  # HTTP routes (thin: validate input, call a service)
│   │   ├── router.py         # aggregates all routers; add new routers here
│   │   ├── deps.py           # shared dependencies: DbSession, CurrentUser
│   │   ├── health.py         # GET /health
│   │   ├── auth.py           # /auth/signup, /login, /refresh, /logout
│   │   └── me.py             # GET /me
│   ├── core/
│   │   ├── config.py         # settings loaded from environment / .env
│   │   ├── errors.py         # AppError and the {code, message, details} error format
│   │   ├── security.py       # password hashing, JWT, opaque token hashing
│   │   └── phone.py          # phone normalization to E.164
│   ├── schemas/              # Pydantic request and response models
│   ├── services/             # business logic, called by routes
│   └── db/
│       ├── base.py           # SQLAlchemy declarative Base
│       ├── session.py        # async engine and get_db() dependency
│       └── models/           # ORM models (imported in models/__init__.py)
├── alembic/                  # migrations
│   ├── env.py                # Alembic config (async, uses DATABASE_URL)
│   └── versions/             # generated migration files (commit these)
├── seeds/                    # seed data
│   ├── __main__.py           # entry point: python -m seeds
│   ├── base.py               # Seeder base class
│   └── seeders/              # one module per seeder; register in __init__.py
├── Dockerfile
├── docker-compose.yml
├── tests/                    # pytest suite (see "Running tests")
├── requirements.txt          # pinned dependencies
├── requirements-dev.txt      # test tools, installed in the dev image
├── pytest.ini
├── alembic.ini
├── .env.example              # copy to .env
└── README.md
```

## Adding a new dependency

1. Install it locally and pin the exact version in `requirements.txt`.
2. Rebuild the image so the team gets it: `docker compose build`.

## Troubleshooting

- **`port is already allocated` on 5432 or 8000.** Another program uses the port. Change `POSTGRES_PORT` or `API_PORT` in `.env`. For a local run, also update the port in `DATABASE_URL`.
- **`/health` returns 503 or the API logs show connection errors.** Check `docker compose ps`. `db` should show `healthy`. If it does not, run `docker compose logs db`.
- **`migrate` exits with an error.** Run `docker compose logs migrate`. The database may be on an older revision than your code, or a migration may be broken.
- **I changed `.env` and nothing changed.** Restart with `docker compose up -d`. Compose reads `.env` at startup.
- **Start over with a clean database.** Run `docker compose down -v`, then `docker compose up --build` and seed again.
- **Docker is not running.** Start Docker Desktop and wait until it reports that it is running.
