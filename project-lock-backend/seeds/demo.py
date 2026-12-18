"""Demo accounts for trying the app by hand: `docker compose exec api python -m seeds.demo`.

Every run starts over: the demo accounts (phones +1 415 555 0101 to 0110) are removed with the real
account-removal code and built again through the real services, so each case is in a state the app can
actually reach. Dates are then moved into the past so locks look lived-in. Development only.

Statuses ("Right now") fade after 12 hours and invite / "end together" links after 24: run it again.
"""

import asyncio
import io
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from PIL import Image, ImageDraw, ImageFont
from sqlalchemy import select, update

from app.core import security
from app.core.config import settings
from app.db.models.breakup_request import BreakupRequest
from app.db.models.invite import Invite
from app.db.models.relationship import Relationship, RelationshipMember
from app.db.models.together import Plan, Wish
from app.db.models.user import User
from app.db.session import SessionLocal, engine
from app.schemas.together import PlanCreate, PlanUpdate, WishCreate, WishUpdate
from app.services import accounts, breakups, invites, photos, together
from app.services.users import lock_users

PASSWORD = "lockdemo123"


@dataclass
class Person:
    n: int
    first: str
    last: str
    joined_days_ago: int
    color: tuple[int, int, int]

    @property
    def phone(self) -> str:
        return f"+1415555{100 + self.n:04d}"

    @property
    def pretty_phone(self) -> str:
        return f"(415) 555-{100 + self.n:04d}"


PEOPLE = [
    Person(1, "Alice", "Nguyen", 90, (255, 176, 196)),
    Person(2, "Bob", "Tran", 85, (150, 200, 255)),
    Person(3, "Chloe", "Pham", 200, (255, 214, 140)),
    Person(4, "Dan", "Le", 190, (170, 225, 180)),
    Person(5, "Emma", "Vo", 6, (210, 180, 255)),
    Person(6, "Finn", "Hoang", 40, (255, 190, 150)),
    Person(7, "Gia", "Do", 38, (160, 230, 230)),
    Person(8, "Hana", "Bui", 60, (240, 200, 220)),
    Person(9, "Ivan", "Dang", 3, (200, 210, 160)),
    Person(10, "Jade", "Ly", 120, (255, 160, 160)),
]
P = {p.n: p for p in PEOPLE}


def face(person: Person) -> bytes:
    """A pastel square with the first initial, standing in for a real photo."""
    return picture(person.first[0], person.color)


def picture(letter: str, color: tuple[int, int, int]) -> bytes:
    img = Image.new("RGB", (512, 512), color)
    draw = ImageDraw.Draw(img)
    draw.ellipse((96, 96, 416, 416), fill=tuple(min(255, c + 40) for c in color))
    font = ImageFont.load_default(size=220)
    draw.text((256, 256), letter, fill=(60, 50, 70), font=font, anchor="mm")
    out = io.BytesIO()
    img.save(out, "JPEG", quality=90)
    return out.getvalue()


async def reset(db) -> None:
    phones = [p.phone for p in PEOPLE]
    for user_id in (await db.scalars(select(User.id).where(User.phone.in_(phones)))).all():
        await lock_users(db, user_id)
        files = await accounts._remove(db, user_id, datetime.now(UTC))
        await db.commit()
        for key in files:
            photos.forget_file(key)


async def create_user(db, person: Person) -> User:
    now = datetime.now(UTC)
    user = User(
        phone=person.phone,
        password_hash=await security.hash_password(PASSWORD),
        first_name=person.first,
        last_name=person.last,
        phone_verified_at=now,
        created_at=now - timedelta(days=person.joined_days_ago),
    )
    db.add(user)
    await db.commit()
    return user


async def lock(db, a: User, b: User) -> str:
    """a invites, b accepts. Returns the relationship id."""
    invite = await invites.create_invite(db, a)
    info = await invites.accept_invite(db, b, invite.token)
    return str(info.relationship_id)


async def backdate_lock(db, relationship_id: str, locked_days_ago: float, ended_days_ago: float | None = None) -> None:
    now = datetime.now(UTC)
    values: dict = {"locked_at": now - timedelta(days=locked_days_ago), "created_at": now - timedelta(days=locked_days_ago)}
    if ended_days_ago is not None:
        values["ended_at"] = now - timedelta(days=ended_days_ago)
    await db.execute(update(Relationship).where(Relationship.id == relationship_id).values(**values))
    await db.execute(
        update(Invite).where(Invite.relationship_id == relationship_id).values(created_at=values["locked_at"], resolved_at=values["locked_at"])
    )
    await db.commit()


async def mood(db, user: User, key: str, note: str | None, minutes_ago: int) -> None:
    await together.set_mood(db, user, key, note)
    await db.execute(
        update(RelationshipMember)
        .where(RelationshipMember.user_id == user.id, RelationshipMember.active)
        .values(mood_set_at=datetime.now(UTC) - timedelta(minutes=minutes_ago))
    )
    await db.commit()


async def alice_and_bob(db, alice: User, bob: User) -> None:
    rel = await lock(db, alice, bob)
    await backdate_lock(db, rel, 47)
    await photos.upload(db, alice, face(P[1]))
    await photos.upload(db, bob, face(P[2]))

    await mood(db, alice, "coffee", "oat latte at the corner place", 20)
    await mood(db, bob, "gaming", "finally beat level 7", 5)

    plans = [
        (alice, "Sushi night", "food", None),
        (bob, "Road trip to Big Sur", "trip", None),
        (alice, "Watch the new Ghibli movie", "watch", None),
        (bob, "Pottery class", "make", None),
        (alice, "Picnic at the lake", "outdoors", 30),
        (bob, "Night market", "event", 12),
    ]
    for who, title, kind, done_days_ago in plans:
        plan = await together.add_plan(db, who, PlanCreate(title=title, kind=kind))
        if done_days_ago is not None:
            other = bob if who is alice else alice
            await together.update_plan(db, other, plan.id, PlanUpdate(done=True))
            await db.execute(
                update(Plan).where(Plan.id == plan.id).values(done_at=datetime.now(UTC) - timedelta(days=done_days_ago))
            )
            await db.commit()

    alice_wishes = [
        WishCreate(title="Lego flower bouquet", price="$50", note="the orchid one please 🌸", starred=True, link="https://www.lego.com/"),
        WishCreate(title="Film camera", price="$120", note="any, as long as it's cute"),
        WishCreate(title="Matcha set", price="$35"),
    ]
    bob_wishes = [
        WishCreate(title="Mechanical keyboard", price="$90", note="brown switches", starred=True),
        WishCreate(title="Hoodie", price="$45", note="size L, dark green"),
        WishCreate(title="Concert tickets", note="anything at the Fillmore"),
    ]
    made = [await together.add_wish(db, alice, w) for w in alice_wishes]
    bob_made = [await together.add_wish(db, bob, w) for w in bob_wishes]
    await together.set_wish_photo(db, alice, made[0].id, picture("L", (255, 200, 210)))
    await together.update_wish(db, alice, made[2].id, WishUpdate(received=True))  # Bob already got her the matcha
    await together.claim_wish(db, alice, bob_made[0].id)  # Alice is secretly getting Bob the keyboard
    await together.claim_wish(db, bob, made[1].id)  # and Bob the film camera


async def build() -> list[tuple[Person, str]]:
    notes: list[tuple[Person, str]] = []
    async with SessionLocal() as db:
        await reset(db)
        u = {p.n: await create_user(db, p) for p in PEOPLE}

        await alice_and_bob(db, u[1], u[2])
        notes += [(P[1], "Locked with Bob for 47 days. Photos, statuses, Our list, wishlists, secret claims."),
                  (P[2], "Locked with Alice. Same lock, the other side.")]

        rel = await lock(db, u[3], u[4])
        await breakups.end_lock_alone(db, u[3])
        await backdate_lock(db, rel, 120, 3)
        await together.add_wish(db, u[3], WishCreate(title="Pilates mat", price="$30"))
        notes += [(P[3], "Single. Ended her lock with Dan alone, 3 days ago (lasted 117 days). Has 1 wish."),
                  (P[4], 'Single. Will see "Chloe ended your lock" when he opens the app.')]

        notes.append((P[5], "Single, never locked, joined 6 days ago. Use her to accept Ivan's invite below."))

        rel = await lock(db, u[6], u[7])
        await backdate_lock(db, rel, 12)
        await photos.upload(db, u[6], face(P[6]))
        await photos.upload(db, u[7], face(P[7]))
        await photos.set_sharing(db, u[7], False)
        request = await breakups.create_breakup_request(db, u[6])
        await db.execute(update(BreakupRequest).where(BreakupRequest.id == request.id).values(created_at=datetime.now(UTC) - timedelta(hours=2)))
        await db.commit()
        notes += [(P[6], "Locked with Gia, 12 days. Asked to end it together 2 hours ago (waiting for Gia)."),
                  (P[7], f"Locked with Finn. Sees Finn's end-together request. Photo sharing OFF. Link: {request.link}")]

        await accounts.schedule_deletion(db, u[8])
        await db.execute(
            update(User).where(User.id == u[8].id).values(
                deletion_requested_at=User.deletion_requested_at - timedelta(days=10),
                delete_after=User.delete_after - timedelta(days=10),
            )
        )
        await db.commit()
        notes.append((P[8], 'Deleting her account: 20 days left. Lookups show "Leaving Lock".'))

        invite = await invites.create_invite(db, u[9])
        notes.append((P[9], f"Single, waiting on an open invite (24 h). Open it as Emma: {invite.link}"))

        # Jade and Dan, before Dan met Chloe: ended together. Gives Dan a two-lock history.
        rel = await lock(db, u[10], u[4])
        req = await breakups.create_breakup_request(db, u[10])
        await breakups.agree_breakup(db, u[4], req.token)
        await backdate_lock(db, rel, 170, 150)
        notes.append((P[10], "Single. Ended a lock with Dan together, 150 days ago. Dan's history has 2 locks."))
    return notes


async def main() -> None:
    if settings.app_env == "production":
        raise SystemExit("Refusing: APP_ENV is 'production'.")
    try:
        notes = await build()
    finally:
        await engine.dispose()
    print(f"\nDemo accounts ready. Password for all: {PASSWORD}\n")
    for person, note in notes:
        print(f"  acc{person.n:<2} {person.first:<6} {person.pretty_phone}   {note}")
    print()


if __name__ == "__main__":
    asyncio.run(main())
