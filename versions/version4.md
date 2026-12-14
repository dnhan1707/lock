# Version 4, part 1: Notifications

Goal: tell people right away when something happens to their invite or their lock, instead of waiting until they open the app.

Builds on [Version 3](version3.md). Everything in v1 to v3 stays as it is: the home screen still refreshes by itself, and every in-app message ("Alex ended your lock.") still appears. A notification is an extra, never the only way to find out.

**Version 4 has three parts.** This file covers part 1, notifications. Part 2 (links that work without the app installed) and part 3 (payments) are still being decided: they need a domain name and decisions on what to charge for. They will be added to this file later.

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
- **Deleting your account while locked** ends the lock (as in v2), so your partner gets "Alice ended your lock." That's the same for "Remove now".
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

## Roadmap

1. Version 4 part 1: notifications (this file).
2. Version 4 parts 2 and 3: links without the app (needs a domain), payments (needs the decisions on what to charge for and the deletion rules).
3. Polish the app.
4. Real SMS (Bird).
5. Put the backend online, release to the App Store and Google Play.
6. Later: vault, ledger, Verified Lock, changing your phone number.
