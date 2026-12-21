# Version 5: Together

Goal: give locked couples small, cute reasons to open the app every day. Version 1 to 4 are about *being* locked; Version 5 is about *doing things* together.

Builds on [Version 4](version4.md). Everything in v1 to v4 stays as it is.

Three features, all only for people who are locked:

1. **Right now**: one tap to tell your partner what you're up to or how you feel ("🎮 Gaming", "🥺 Need a hug").
2. **Wishlists**: each of you keeps a gift wishlist the other can see. Your partner can secretly mark "I'll get this 🎁".
3. **Our list**: one shared list of things you want to do together. Tick them off together.

**Not in Version 5:** chat, photos in "Our list", reminders, sharing lists outside the couple, anything for people who aren't locked.

Points marked **(default)** were decided by Claude while the user was away; they are the proposed behavior and can be changed.

## The ideas

- **Tiny effort, big feeling.** Setting your status is one tap. Adding a wish or a plan is one line.
- **Surprises stay surprises.** You never see whether your partner is getting you something from your wishlist.
- **It belongs to the lock.** "Right now" and "Our list" exist only inside a lock. When the lock ends, they're gone with it.
- **Cute, not noisy.** Notifications for the things that matter, never a flood.

## 1. Right now

### Setting it
1. The locked home shows a **Right now** card at the top: your partner's status, and a **Set yours** button.
2. **Set yours** opens a picker with two groups of big emoji tiles:
   - **Doing**: 🎮 Gaming, ☕ Coffee, 💼 Working, 📚 Studying, 🏋️ Working out, 🍳 Cooking, 🍜 Eating, 🚗 On the road, ✈️ Travelling, 🛍️ Shopping, 📺 Watching something, 🎧 Music, 😴 Sleeping, 🛁 Self-care, 🎉 Out with friends.
   - **Feeling**: 🥰 Missing you, 😊 Happy, 😌 Chill, 🥱 Tired, 😤 Stressed, 🤒 Sick, 🥺 Need a hug, 🤩 Excited.
3. You can add a short note, up to 60 characters ("finally beat level 7").
4. Tap a tile: it's set. The card shows yours too, with **Clear**.

### What your partner sees
- On their locked home: a big bubble, "**Bob** is 🎮 Gaming", the note under it, and "12 minutes ago".
- **(default)** A status older than **12 hours** fades away: "Bob hasn't shared lately". Nobody sees "Sleeping" from last week.
- A notification: "Bob is 🎮 Gaming" / "finally beat level 7". **(default)** At most one every **10 minutes** per person; changes in between update the screen but don't buzz the phone again. Clearing your status never notifies.

### Rules
- Only while locked. When the lock ends, both statuses are gone. A new lock starts with none.
- Only the tiles above (the app and the server share the list), plus the optional note.

## 2. Wishlists

### Your wishlist
- From the locked home: **🎁 Wishlists**, with two tabs, **Bob's** and **Mine**.
- **Add a wish**: a name (required, up to 80 characters), and optionally a link (a shop page), a price ("$25"), a note ("size M, the blue one"), and a **photo** (same rules as profile photos: cleaned, no location, up to 5 MB).
- **⭐ Really want**: starred wishes are shown first.
- **Got it 🎉**: you mark a wish as received; it moves to a "Got it" section for both of you.
- Edit or delete any wish. At most 100 wishes.
- **(default)** Your wishlist is yours, not the lock's: it stays when a lock ends, and a future partner would see it. You can clean it up any time.

### Your partner's wishlist
- You see their wishes, newest first, starred first, with photo, price, note and a **Open link** button.
- **I'll get this 🎁**: marks the wish as yours to buy. **Only you see this.** Your partner never learns which wishes are taken, so surprises stay surprises. Tap again to undo.
- **(default)** If the lock ends, every "I'll get this" from that lock is forgotten.
- A notification when your partner adds a wish: "Bob added a wish 🎁" / "Lego flowers".

## 3. Our list

- From the locked home: **📝 Our list**. One list for the two of you. Both can add, edit, tick off and delete anything.
- **Add a plan**: a name (up to 80 characters) and a kind, shown as an emoji: 🍽️ Food, ✈️ Trip, 🎬 Watch, 🏞️ Outdoors, 🎨 Make something, 🎟️ Event, 💫 Other.
- Each plan shows who added it ("added by Bob").
- **Done ✓**: ticks it off for both of you; it moves to "**Done together 🎉**" with the date. Untick to bring it back.
- At most 200 plans.
- Notifications: "Bob added a plan 📝" / "Picnic at the lake", and "Bob ticked off a plan 🎉" / "Picnic at the lake".
- **(default)** The list belongs to the lock. When the lock ends it's gone for both. Locking again later (even with the same person) starts a new, empty list.

## 4. Tabs

Added after the first build (2026-12-21). Three tabs along the bottom: **Home · Look up · Profile**.

- **Why:** while you're locked, a big "Look someone up" button on your home sends the wrong message. Looking people up is still useful (friends, a date), so it moves to its own tab instead of disappearing.
- **"Look up", not "Search":** you can only look someone up by their exact phone number. There is no browsing people (Version 3), and "Search" would suggest there is.
- **Home changes with your status.**
  - Locked: the couple card, Right now, Wishlists and Our list, and the ways to end the lock. Nothing else.
  - Single: the invite to lock in comes first. Below it, a smaller "Check someone's status" card opens Look up.
- **Profile** is your profile, history, photo and privacy settings, Delete account and Log out.
- **Everything else opens over the tabs**, without the tab bar: the Right now picker, wishlists, Our list, editing a wish, reporting a photo, deleting the account, and invite and breakup links.
- **No tabs while an older account must verify its number.** The server refuses everything else until then, so home shows only the verify screen and Log out.
- "See what others see" on Profile switches to Look up with your own number, even if Look up was already open.

## Edge cases Version 5 must handle

- Someone who isn't locked tries to use Right now or Our list, or to see a partner wishlist: refused ("You're not locked.").
- Both edit the same plan at the same moment: the last change wins; nothing crashes. Both tick it off at once: it's done once.
- "I'll get this" on a wish the owner just deleted: "This wish is gone."
- Someone tries to change their partner's wish, or a plan from another couple: refused.
- The lock ends while someone has the list open: the next action says the lock has ended.
- An account is removed: its wishes and wish photos are deleted; plans it added stay for the ex until their lock data goes, with "added by a deleted account".
- A wish link that isn't a web address (`javascript:`, `file:`): refused.

## What Version 5 builds (product view)

### Screens
- **Locked home:** the Right now card, and two big tiles, 🎁 Wishlists and 📝 Our list.
- **Right now picker:** the tiles, the note, Clear.
- **Wishlists:** Bob's / Mine tabs, add and edit a wish (with photo), Got it, I'll get this.
- **Our list:** the plans, add, edit, done, Done together.
- **Tabs:** Home, Look up, Profile along the bottom; the open one marked with highlighter.

### Must-have tests
- Right now: set, change, clear; only the tiles allowed; the partner sees it; it fades after 12 hours; notifications at most every 10 minutes; gone when the lock ends.
- Wishlists: add, edit, star, got it, delete, photo (cleaned); the partner sees them; "I'll get this" is never shown to the owner; forgotten when the lock ends; limits; bad links refused.
- Our list: both can add, edit, tick off, delete; who added it; done once even when both tick at once; another couple's plans can't be touched; gone when the lock ends.
- Nothing works without a lock, except managing your own wishlist.

## Known gaps in Version 5 (accepted for now)

- **No reminders** ("You've had 'Picnic' on your list for a month!").
- **No history of statuses**: only the current one.
- **A future partner sees your old wishes** unless you delete them.

## Roadmap

Unchanged from Version 4, with Version 5 after the partner photo: links without the app, payments (Verified Lock), polish, real SMS, release.
