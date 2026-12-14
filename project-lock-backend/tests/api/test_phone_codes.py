"""Phone codes (Version 3): signup, verifying an existing account, forgot password.

No real SMS: every code is settings.verification_fixed_code (CODE in tests).
"""

from datetime import timedelta

import httpx
import pytest
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.db.models.phone_code import PhoneCode
from app.db.models.user import User
from tests.conftest import CODE, PASSWORD, NewUserFn, SignupFn, TestUser, bearer

PHONE = "+1 415 555 0100"
E164 = "+14155550100"
NEW_PASSWORD = "a brand new password"


def _signup_body(code: str = CODE, phone: str = PHONE) -> dict[str, str]:
    return {"phone": phone, "password": PASSWORD, "first_name": "Alice", "last_name": "A", "code": code}


async def _code_row(db: AsyncSession, purpose: str, phone: str = E164) -> PhoneCode | None:
    return await db.scalar(
        select(PhoneCode).where(PhoneCode.phone == phone, PhoneCode.purpose == purpose).execution_options(
            populate_existing=True
        )
    )


async def _age_code(db: AsyncSession, purpose: str, *, sent_ago: timedelta, phone: str = E164) -> None:
    """Pretend the code was sent `sent_ago` earlier (its expiry moves with it)."""
    row = await _code_row(db, purpose, phone)
    assert row is not None
    row.sent_at -= sent_ago
    row.expires_at -= sent_ago
    await db.commit()


async def _unverify(db: AsyncSession, user: TestUser) -> None:
    """Make the user look like an account from before Version 3."""
    await db.execute(update(User).where(User.id == user.id).values(phone_verified_at=None))
    await db.commit()


# --- Signup ---------------------------------------------------------------------------------------


async def test_signup_without_asking_for_a_code_fails(client: httpx.AsyncClient, db: AsyncSession) -> None:
    resp = await client.post("/auth/signup", json=_signup_body())
    assert resp.status_code == 400
    assert resp.json()["code"] == "INVALID_CODE"
    assert await db.scalar(select(func.count()).select_from(User)) == 0


async def test_wrong_code_counts_down_then_locks_the_code(client: httpx.AsyncClient, db: AsyncSession) -> None:
    await client.post("/auth/signup/code", json={"phone": PHONE})
    for left in range(settings.verification_max_attempts - 1, -1, -1):
        resp = await client.post("/auth/signup", json=_signup_body("WRONG"))
        assert resp.status_code == 400
        assert resp.json()["code"] == "INVALID_CODE"
        assert resp.json()["details"] == {"attempts_left": left}

    # Out of tries: even the right code is refused now.
    resp = await client.post("/auth/signup", json=_signup_body())
    assert resp.json()["code"] == "TOO_MANY_ATTEMPTS"
    assert await db.scalar(select(func.count()).select_from(User)) == 0

    # A new code (after the resend wait) starts over.
    await _age_code(db, "signup", sent_ago=timedelta(seconds=31))
    assert (await client.post("/auth/signup/code", json={"phone": PHONE})).status_code == 200
    assert (await client.post("/auth/signup", json=_signup_body())).status_code == 201


async def test_code_ignores_case_and_spaces(client: httpx.AsyncClient) -> None:
    await client.post("/auth/signup/code", json={"phone": PHONE})
    resp = await client.post("/auth/signup", json=_signup_body(f"  {CODE.lower()} "))
    assert resp.status_code == 201


async def test_expired_code(client: httpx.AsyncClient, db: AsyncSession) -> None:
    await client.post("/auth/signup/code", json={"phone": PHONE})
    await _age_code(db, "signup", sent_ago=timedelta(minutes=settings.verification_code_ttl_minutes, seconds=1))
    resp = await client.post("/auth/signup", json=_signup_body())
    assert resp.status_code == 400
    assert resp.json()["code"] == "CODE_EXPIRED"


async def test_resend_waits_then_replaces_the_code(client: httpx.AsyncClient, db: AsyncSession) -> None:
    assert (await client.post("/auth/signup/code", json={"phone": PHONE})).status_code == 200
    await client.post("/auth/signup", json=_signup_body("WRONG"))

    too_soon = await client.post("/auth/signup/code", json={"phone": PHONE})
    assert too_soon.status_code == 429
    assert too_soon.json()["code"] == "CODE_RECENTLY_SENT"
    assert 1 <= too_soon.json()["details"]["retry_after"] <= settings.verification_resend_seconds

    await _age_code(db, "signup", sent_ago=timedelta(seconds=31))
    assert (await client.post("/auth/signup/code", json={"phone": PHONE})).status_code == 200
    row = await _code_row(db, "signup")
    assert row is not None and row.attempts == 0  # a fresh code: tries start over


async def test_code_is_stored_hashed_and_used_once(client: httpx.AsyncClient, db: AsyncSession) -> None:
    await client.post("/auth/signup/code", json={"phone": PHONE})
    row = await _code_row(db, "signup")
    assert row is not None and CODE.encode() not in row.code_hash
    await client.post("/auth/signup", json=_signup_body())
    assert await _code_row(db, "signup") is None


async def test_codes_switched_off(client: httpx.AsyncClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "verification_fixed_code", None)
    for path in ("/auth/signup/code", "/auth/password-reset/code"):
        resp = await client.post(path, json={"phone": PHONE})
        assert resp.status_code == 503
        assert resp.json()["code"] == "VERIFICATION_UNAVAILABLE"


async def test_the_code_is_the_configured_one(
    client: httpx.AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "verification_fixed_code", "OTHERCODE")
    await client.post("/auth/signup/code", json={"phone": PHONE})
    assert (await client.post("/auth/signup", json=_signup_body(CODE))).json()["code"] == "INVALID_CODE"
    assert (await client.post("/auth/signup", json=_signup_body("othercode"))).status_code == 201


# --- Verifying an existing account ------------------------------------------------------------------


async def test_unverified_account_can_only_see_me_and_verify(
    client: httpx.AsyncClient, db: AsyncSession, new_user: NewUserFn
) -> None:
    alice = await new_user("Alice")
    await _unverify(db, alice)

    me = await client.get("/me", headers=alice.headers)
    assert me.status_code == 200 and me.json()["phone_verified"] is False

    blocked = [
        ("POST", "/invites"),
        ("GET", "/invites/current"),
        ("GET", "/invites/sometoken"),
        ("POST", "/lock/end"),
        ("POST", "/lock/breakup-requests"),
        ("GET", "/breakups/sometoken"),
        ("GET", "/me/history"),
        ("POST", "/me/deletion"),
        ("DELETE", "/me"),
    ]
    for method, path in blocked:
        resp = await client.request(method, path, headers=alice.headers)
        assert resp.status_code == 403, (method, path)
        assert resp.json()["code"] == "PHONE_NOT_VERIFIED"

    # Logging out still works.
    out = await client.post("/auth/logout", json={"refresh_token": alice.tokens["refresh_token"]})
    assert out.status_code == 204


async def test_verify_existing_account(client: httpx.AsyncClient, db: AsyncSession, new_user: NewUserFn) -> None:
    alice = await new_user("Alice")
    await _unverify(db, alice)

    sent = await client.post("/me/phone-verification/code", headers=alice.headers)
    assert sent.status_code == 200
    wrong = await client.post("/me/phone-verification", json={"code": "WRONG"}, headers=alice.headers)
    assert wrong.json()["code"] == "INVALID_CODE"
    ok = await client.post("/me/phone-verification", json={"code": CODE}, headers=alice.headers)
    assert ok.status_code == 204

    assert (await client.get("/me", headers=alice.headers)).json()["phone_verified"] is True
    assert (await client.post("/invites", headers=alice.headers)).status_code == 201


async def test_verify_without_asking_for_a_code(
    client: httpx.AsyncClient, db: AsyncSession, new_user: NewUserFn
) -> None:
    alice = await new_user("Alice")
    await _unverify(db, alice)
    resp = await client.post("/me/phone-verification", json={"code": CODE}, headers=alice.headers)
    assert resp.json()["code"] == "INVALID_CODE"


async def test_already_verified(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice = await new_user("Alice")
    sent = await client.post("/me/phone-verification/code", headers=alice.headers)
    assert sent.status_code == 409
    assert sent.json()["code"] == "PHONE_ALREADY_VERIFIED"
    # Entering a code again (a double tap) is fine.
    again = await client.post("/me/phone-verification", json={"code": "anything"}, headers=alice.headers)
    assert again.status_code == 204


async def test_a_code_only_works_for_its_purpose(
    client: httpx.AsyncClient, db: AsyncSession, new_user: NewUserFn
) -> None:
    alice = await new_user("Alice")  # phone +1 415 555 0100
    await _unverify(db, alice)
    await client.post("/auth/password-reset/code", json={"phone": PHONE})
    resp = await client.post("/me/phone-verification", json={"code": CODE}, headers=alice.headers)
    assert resp.json()["code"] == "INVALID_CODE"


# --- Forgot password --------------------------------------------------------------------------------


async def test_reset_code_answers_the_same_for_unknown_numbers(
    client: httpx.AsyncClient, db: AsyncSession, signup: SignupFn
) -> None:
    await signup(phone=PHONE)
    known = await client.post("/auth/password-reset/code", json={"phone": PHONE})
    unknown = await client.post("/auth/password-reset/code", json={"phone": "+1 415 555 0199"})
    assert (known.status_code, known.json()) == (unknown.status_code, unknown.json())
    assert known.status_code == 200
    # Asking again too soon answers the same too, and doesn't replace the code.
    first = await _code_row(db, "reset")
    assert first is not None
    sent_at = first.sent_at
    again = await client.post("/auth/password-reset/code", json={"phone": PHONE})
    assert (again.status_code, again.json()) == (known.status_code, known.json())
    row = await _code_row(db, "reset")
    assert row is not None and row.sent_at == sent_at
    # Nothing is stored for a number with no account.
    assert await _code_row(db, "reset", "+14155550199") is None


async def test_reset_password(client: httpx.AsyncClient, signup: SignupFn) -> None:
    old = await signup(phone=PHONE)
    await client.post("/auth/password-reset/code", json={"phone": PHONE})
    resp = await client.post(
        "/auth/password-reset", json={"phone": "(415) 555-0100", "code": CODE, "new_password": NEW_PASSWORD}
    )
    assert resp.status_code == 200
    assert (await client.get("/me", headers=bearer(resp.json()["access_token"]))).status_code == 200

    # Other sessions are logged out; only the new password works.
    assert (await client.post("/auth/refresh", json={"refresh_token": old["refresh_token"]})).status_code == 401
    assert (await client.post("/auth/login", json={"phone": PHONE, "password": PASSWORD})).status_code == 401
    assert (await client.post("/auth/login", json={"phone": PHONE, "password": NEW_PASSWORD})).status_code == 200

    # The code is used up.
    again = await client.post(
        "/auth/password-reset", json={"phone": PHONE, "code": CODE, "new_password": "yet another password"}
    )
    assert again.json()["code"] == "INVALID_CODE"


@pytest.mark.parametrize("phone", ["+1 415 555 0199", "12345"])
async def test_reset_for_unknown_or_invalid_number(client: httpx.AsyncClient, signup: SignupFn, phone: str) -> None:
    await signup(phone=PHONE)
    resp = await client.post("/auth/password-reset", json={"phone": phone, "code": CODE, "new_password": NEW_PASSWORD})
    assert resp.status_code == 400
    assert resp.json()["code"] == "INVALID_CODE"


async def test_reset_wrong_code_counts(client: httpx.AsyncClient, db: AsyncSession, signup: SignupFn) -> None:
    await signup(phone=PHONE)
    await client.post("/auth/password-reset/code", json={"phone": PHONE})
    wrong = {"phone": PHONE, "code": "WRONG", "new_password": NEW_PASSWORD}
    resp = await client.post("/auth/password-reset", json=wrong)
    assert resp.json()["details"] == {"attempts_left": settings.verification_max_attempts - 1}
    row = await _code_row(db, "reset")
    assert row is not None and row.attempts == 1
    assert (await client.post("/auth/login", json={"phone": PHONE, "password": PASSWORD})).status_code == 200


async def test_reset_also_verifies_the_number(client: httpx.AsyncClient, db: AsyncSession, new_user: NewUserFn) -> None:
    alice = await new_user("Alice")
    await _unverify(db, alice)
    await client.post("/auth/password-reset/code", json={"phone": PHONE})
    resp = await client.post("/auth/password-reset", json={"phone": PHONE, "code": CODE, "new_password": NEW_PASSWORD})
    me = await client.get("/me", headers=bearer(resp.json()["access_token"]))
    assert me.json()["phone_verified"] is True


async def test_reset_keeps_a_pending_deletion(client: httpx.AsyncClient, new_user: NewUserFn) -> None:
    alice = await new_user("Alice")
    await client.post("/me/deletion", headers=alice.headers)
    await client.post("/auth/password-reset/code", json={"phone": PHONE})
    resp = await client.post("/auth/password-reset", json={"phone": PHONE, "code": CODE, "new_password": NEW_PASSWORD})
    me = await client.get("/me", headers=bearer(resp.json()["access_token"]))
    assert me.json()["deletion"] is not None


async def test_removing_an_account_removes_its_codes(
    client: httpx.AsyncClient, db: AsyncSession, new_user: NewUserFn
) -> None:
    alice = await new_user("Alice")
    await client.post("/auth/password-reset/code", json={"phone": PHONE})
    assert (await client.delete("/me", headers=alice.headers)).status_code == 204
    assert await db.scalar(select(func.count()).select_from(PhoneCode)) == 0


# --- Settings -------------------------------------------------------------------------------------


def test_fixed_code_is_refused_in_production() -> None:
    from app.core.config import Settings

    with pytest.raises(ValueError, match="VERIFICATION_FIXED_CODE"):
        Settings(
            app_env="production",
            database_url="postgresql+asyncpg://x/y",
            jwt_secret="a" * 40,
            verification_fixed_code="CHOCOPIE",
        )
    ok = Settings(
        app_env="production", database_url="postgresql+asyncpg://x/y", jwt_secret="a" * 40, verification_fixed_code=" "
    )
    assert ok.verification_fixed_code is None  # blank means switched off

