# Version 4

Version 4 has three parts that are decided, and two that are still waiting on decisions:

1. **Notifications**: tell people right away when something happens to their invite or their lock. Built.
2. **Harder to hide**: deleting always takes 30 days, profiles show when the account was made, and lookups show when someone is leaving. [Jump to part 2](#part-2-harder-to-hide)
3. **Partner photo**: while you're locked, your profile shows your partner's face. [Jump to part 3](#part-3-partner-photo)

Still waiting: links that work without the app (needs a domain name), and payments (needs a decision on prices and rules; the plan is to charge for Verified Lock, see the roadmap).

# Part 1: Notifications

Goal: tell people right away when something happens to their invite or their lock, instead of waiting until they open the app.

Builds on [Version 3](version3.md). Everything in v1 to v3 stays as it is: the home screen still refreshes by itself, and every in-app message ("Alex ended your lock.") still appears. A notification is an extra, never the only way to find out.

**Not in part 1:** links without the app, payments, store release, real SMS, notification settings per type, email.

Points marked **(default)** were not decided explicitly; they are the proposed behavior and can be changed.

## The ideas

- **Notify the other person.** You get a notification when someone else does something that affects you. You never get one for something you did yourself.
- **Ask nicely, once.** The app doesn't throw the phone's permission popup at you on first launch. It explains first, and you can say "Not now".
- **The app stays the truth.** A notification only says "something happened". Tapping it opens the app, which shows the real, current state.

## When you get a notification

| What happened | Who is told | Title | Text |
| --- | --- | --- | --- |
| Bob accepts Alice's invite | Alice | You're locked in 🔒 | Bob accepted your invite. |
| Bob declines Alice's invite | Alice | Invite declined | Bob didn't accept your invite. |
| Alice ends the lock alone | Bob | Your lock has ended | Alice ended your lock. |
| Alice asks to end it together | Bob | Alice wants to end your lock together | Open Lock to answer. |
| Bob agrees to end it together | Alice | Your lock has ended | Bob agreed to end your lock together. |
| Bob says no to ending it together | Alice | Bob wants to stay locked | Your lock continues. |
| Your account will be deleted in 3 days | You | Your account will be deleted in 3 days | Open Lock if you want to keep it. |

Notes:
- **Deleting your account while locked** ends the lock (as in v2), so your partner gets "Alice ended your lock."
- **(default)** The deletion reminder is sent once, 3 days before the date. Cancelling the deletion and asking again later sends a new reminder.
- **(default)** No notification when an invite simply expires: nothing happened, and the waiting screen already shows it.
- **(default)** No notification for being looked up. Search stays quiet on both sides.
- Names are first names only. **(default)** They can show on the lock screen of the phone, like any messaging app.

## Turning notifications on

1. After logging in (and verifying your number), the home screen shows a card: "**Turn on notifications?** We'll tell you when someone accepts your invite or something changes with your lock." with **Turn on** and **Not now**.
2. **Turn on** shows the phone's own permission popup.
   - Allowed: the card disappears; this phone now gets notifications.
   - Not allowed: the card disappears. **(default)** The app doesn't ask again (the phone wouldn't show the popup a second time anyway). You can turn it on later in the phone's Settings.
3. **Not now** hides the card on this phone. **(default)** It doesn't come back.
4. If notifications are already allowed (for example after logging in again), the app quietly connects this phone; no card.
5. The web version of the app never shows the card: notifications are for phones.

## Phones and accounts

- One account can have several phones. Every phone that turned notifications on gets them. **(default)** At most 10 phones per account; the oldest is dropped.
- One phone belongs to one account at a time. If Bob logs in on Alice's phone, that phone gets Bob's notifications from then on, not Alice's.
- **Log out**: this phone stops getting notifications for that account.
- **Forgot password**: every phone is logged out (v3), and every phone stops getting notifications. The phone where you reset it connects again.
- **Account removed**: all its phones are forgotten.
- If a phone uninstalls the app, the server forgets that phone the next time a notification can't be delivered to it.

## Tapping a notification

- Opens the app on the home screen, which shows the current state (locked, the "your lock ended" message, the breakup question, the deletion banner).
- If the app is already open, the screen refreshes at once, and the notification still shows at the top.
- If you're logged out, tapping it opens the login screen.

## How it works (short)

- The app asks the phone for a **push token** (an address for this phone) through Expo's free push service, which passes messages on to Apple and Google.
- The app sends the token to our backend. The backend keeps it with the account.
- When something happens, the backend sends the message to Expo **after** the change is saved. If saving fails, nothing is sent. If sending fails, the change still stands; the app shows it next time it's opened.
- Notifications never contain tokens, links or phone numbers; only the title, text and the kind of event.

## Edge cases part 1 must handle

- Two phones on one account: both are told.
- A phone that moved to another account: only the new account's events reach it.
- An event whose transaction fails (for example two people accept at the same moment and one loses): only the winning one sends a notification.
- A double tap or retry (accepting again, agreeing again): no second notification.
- Expo is down or slow: the action still succeeds, quickly.
- A phone token Expo says is no longer valid: forgotten.
- Logged out, or password reset: that phone gets nothing more for the account.

## What part 1 builds (product view)

### Screens
- **Home:** the "Turn on notifications?" card (only on phones, only when the phone hasn't been asked yet and you haven't said "Not now").
- No new screens.

### Must-have tests
- Each event in the table sends exactly one notification, to the right person, with the right text, and nothing to the person who did it.
- A failed or repeated action sends nothing.
- Logout, password reset and account removal stop notifications for that account.
- A phone moving between accounts only gets the new account's notifications.
- The deletion reminder is sent once.
- A failing push service doesn't break the action.
- App: the card shows only when it should; "Turn on" connects the phone; "Not now" hides it; a phone already allowed connects without the card; logout tells the backend to forget the phone; a notification arriving refreshes the home screen.

## Trying it

Notifications can't be tested in Expo Go or in a web browser. They need a **development build** of the app installed on a real phone (made once with EAS, Expo's build service), and:
- **Android:** a free Firebase project connected to EAS, so Google can deliver the messages.
- **iPhone:** an Apple Developer account ($99 a year), which the App Store needs anyway.

The backend can stay on your computer while testing: it only sends messages out to Expo; nothing has to reach it from the internet beyond what the app already does.

## Known gaps in part 1 (accepted for now)

- **Delivery receipts are not checked.** Expo can tell us later whether Apple or Google actually delivered a message; we only read the first answer. Good enough until there are many users.
- **No per-type settings.** It's all or nothing, set in the phone's Settings.
- **No retry.** A message that fails to send is not tried again; the app shows the change when opened.

# Part 2: Harder to hide

Goal: make it costly and obvious to wipe your past. Anyone can still delete their account, and the law says we must allow that, but deleting can't be a quick way to hide a history of short locks.

**Not in part 2:** remembering phone numbers after an account is gone (that needs legal advice first, see the roadmap), photos (part 3).

## The ideas

- **Deleting is slow.** It always takes 30 days. During that time you can't start a new lock.
- **New looks new.** Every profile shows when the account was made. A brand-new account with no past locks is something people can notice.
- **Leaving is visible.** While your deletion is pending, people who look you up can see it.

## Deleting your account

1. "**Remove now**" is gone. The only choice is **Delete in 30 days**, still free.
2. Everything else from v2 stays the same:
   - Deleting while locked ends the lock, and your partner is told (and gets a notification, part 1).
   - While deletion is pending you can log in, you see the banner with **Cancel deletion**, and you can't send or accept invites.
   - The reminder notification comes 3 days before (part 1).
   - On day 30 the account and everything in it is removed, and the phone number can sign up again as a new account.
3. **(default)** An app that still asks the server to remove right away gets an error, so it never thinks the account is already gone.
4. Accounts already scheduled for deletion keep their date.

## "Joined" date

Every profile shows when the account was made:

| Account age | Shows |
| --- | --- |
| Less than a day | Joined today |
| 1 day | Joined yesterday |
| 2 to 59 days | Joined 12 days ago |
| 60 days or more | Joined March 2026 |

- Shown in lookups, on your own profile, and in **See what others see**.
- **(default)** Only the month and year for older accounts: the exact day isn't needed.
- Cancelling a deletion doesn't change the date. A new account on the same number starts from the day it was made.

## "Leaving Lock"

- While someone's deletion is pending, their lookup shows **Leaving Lock** next to their status: "Single · Leaving Lock".
- **(default)** No date is shown, only that they're leaving.
- Cancelling the deletion removes the label at once.
- You see it on your own profile too, in **See what others see**, so it's never a surprise.

## Edge cases part 2 must handle

- Asking for deletion, cancelling, and asking again: the label appears and disappears each time; the join date never changes.
- The old "remove right away" request is refused, and the account stays as it was.
- Someone looks you up while your deletion is pending: they see "Leaving Lock". After day 30: "No one on Project Lock has this number."

## What part 2 builds (product view)

### Screens
- **Delete account:** only the 30-day choice; the wording no longer mentions removing right away.
- **Lookup result and your profile:** the "Joined" line and the "Leaving Lock" label.

### Must-have tests
- Removing right away is refused; deletion always waits 30 days.
- The join date shows correctly at each age in the table, including the borders (exactly 1 day, 59 and 60 days).
- "Leaving Lock" shows only while deletion is pending, and disappears when it's cancelled.
- A lookup still never shows partner names, who ended a lock, or exact dates of past locks.

# Part 3: Partner photo

Goal: while you're locked, your profile shows your partner's face. Someone who looks you up sees at a glance that you're taken.

**Not in part 3:** a paid storage service (photos are kept on our server for now), the automatic nudity filter (comes before store release, like real SMS), blocking people (also before store release).

## The ideas

- **A face says more than a word.** "Locked" is easy to miss. Someone else's face in your profile picture isn't.
- **Free, every lock.** Changing the photo never costs money.
- **Your face, your choice.** Your photo only shows on your partner's profile if you allow it.
- **Photos are private files.** Nobody can find them by guessing a link.

## Your photo

1. On the Profile page: **Add photo**, from the photo library or the camera. The app crops it to a square.
2. **Change photo** and **Remove photo** at any time.
3. Rules for the file:
   - JPEG, PNG or HEIC (iPhone photos), up to 5 MB.
   - The server shrinks it to a normal profile size and saves it again as JPEG.
   - **Hidden data is removed**, including the GPS location where the photo was taken.
4. No photo: your initials in a coloured circle, as now.
5. **(default)** Only verified accounts can add a photo, like every other feature since v3. At most 10 uploads per hour.

## Whose face is shown

| You are | Your profile and your lookups show |
| --- | --- |
| Not locked | Your own photo (or your initials) |
| Locked with Bob | **Bob's photo**, with a small 🔒 badge |
| Locked with Bob, and Bob doesn't share his photo (or has none) | On your own home and profile: Bob's initials with a ❤️. In lookups: just a ❤️, because initials would give away part of his name. |

- **This changes a v3 rule.** In v3 a searcher never learned anything about your partner. Now they can see your current partner's **face**, but still not their name. Past partners are never shown in any way.
- Your own profile page shows it the same way, so you see what others see.

## Sharing your photo with your partner's profile

- A setting on the Profile page: **Show my photo on my partner's profile**. **(default)** On.
- The invite screen and the accept screen both say: "While you're locked, your photo shows on each other's profile." with a link to the setting.
- Turning it off works at once, also in the middle of a lock: your partner's profile switches to your initials with a ❤️.

## When the lock ends or an account goes

- **Lock ends** (alone or together): both profiles switch back to their own photos right away. Your photo never stays on an ex's profile.
- **Deletion pending:** your photo still shows (the account still exists).
- **Account removed:** the photo file is deleted with everything else.

## Reporting a photo

- Anyone who can see a photo can tap **Report**: nudity, not a real person, offensive, or other.
- **(default)** The photo stays up after a report. Reports are saved so we can review them; there is no review screen yet.
- Reporting the same photo twice counts once.

## How it works (short)

- Photos are saved in a folder on the server, kept in a Docker volume, so they survive restarts.
- All photo code goes through one small "photo store" piece. Before the app goes online it is switched to a storage service (planned: Cloudflare R2) without changing anything else. Tests keep photos in memory.
- The server never gives out a permanent link. A profile or lookup answer includes a photo link that stops working after a few minutes.

## Edge cases part 3 must handle

- A file that isn't really an image, is too big, or is a format we don't take: refused, nothing saved.
- A photo with a GPS location: saved without it.
- Changing your photo while locked: your partner's profile shows the new one.
- Turning sharing off while locked: your face disappears from your partner's profile at once.
- An expired photo link: doesn't work; asking for the profile again gives a fresh one.
- The lock ends while someone has a lookup open: refreshing shows the person's own photo again.

## What part 3 builds (product view)

### Screens
- **Profile:** add, change and remove photo; the sharing setting.
- **Home, lookup result, your profile:** the photo (or the partner's photo, or initials).
- **Invite and accept screens:** the line about photos.
- **Report** on any photo you can see.

### Must-have tests
- Each row of the "whose face" table, including sharing turned off.
- The photo switches back the moment a lock ends, alone or together, and when a partner's account is removed.
- Bad files are refused; hidden data and location are removed from saved photos.
- Photo links expire; a photo can't be fetched without a valid link.
- Removing an account deletes its photo file.
- A lookup still never shows partner names or anything about past partners.

## Known gaps in parts 2 and 3 (accepted for now)

- **A new phone number still means a fresh start.** Deleting and waiting 30 days, or getting a second number, gives a clean history. The join date makes it visible, but doesn't stop it. See the roadmap.
- **No automatic photo check.** Until the nudity filter is added, only reports catch bad photos.
- **No way to block someone yet.** App stores require it for apps where users upload photos; it comes before store release.
- **Photos live on one server.** Fine on your computer; they move to a storage service before going online. *(Done 2026-12-16: `PHOTO_STORE=s3` keeps them in a private Amazon S3 bucket.)*
- **A link already given out keeps working for a few minutes.** Turning sharing off or changing your photo takes effect at once for anyone who opens or refreshes a profile, but someone who already loaded your photo can keep it on screen until the link expires (about 10–15 minutes).

## Roadmap

1. Version 4 part 1: notifications. Built.
2. Version 4 parts 2 and 3: harder to hide, partner photo (this file).
3. Links that work without the app (needs a domain name).
4. Payments. The plan is to charge for **Verified Lock** and optional extras, never for locking and never for changing your photo.
5. Polish the app.
6. Real SMS (Bird). Refuse internet phone numbers (like Google Voice) at signup, so a second account needs a real SIM card.
7. Before release: the automatic nudity filter, blocking people, photos moved to a storage service.
8. Put the backend online, release to the App Store and Google Play.
9. Verified Lock: an ID check through a service like Persona or Stripe Identity. One person, one account at a time, so nobody can keep a second "clean" account on another number.
10. **Needs a lawyer first:** keep a scrambled fingerprint of a phone number or ID after an account is removed, for a limited time, so a returning person shows "had an account before".
11. Later: vault, ledger, changing your phone number.
