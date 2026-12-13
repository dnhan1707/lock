# Version 2: The lock has a full life

Goal: a lock can now **end**, and nothing is forgotten. Either person can leave at any time, the other person is told, and both keep a history of the lock written from their own side. Users get a profile page, and can delete their account.

Builds on [Version 1](version1.md). Everything in v1 stays as it is.

**Not in v2:** SMS verification, password reset, searching for other users or seeing their profile (all Version 3), push notifications, real payments, web fallback for links (Version 4). No external services, same as v1.

Points marked **(default)** were not decided explicitly; they are the proposed behavior and can be changed.

## The ideas

- **Anyone can leave.** Locking still needs both people. Ending a lock needs only one. Nobody is trapped.
- **History stays.** Ending a lock does not erase it. Each person keeps a history entry for every lock they had.
- **Each side has its own story.** The person who ended the lock and the person whose lock was ended see different wording.
- **Lock again right away.** After a breakup you are single and can lock with anyone, including the same person.
- **Your data leaves only when you ask.** Deleting your account removes everything after 30 days, or right away with "Remove now".

## The main flows

### 1. Breaking up alone
1. Alice is locked with Bob. On the Locked screen she taps **End lock**.
2. She sees one clear confirmation: "End your lock with Bob? Bob will be told. This can't be undone." with **End lock** and **Cancel**.
3. She confirms. The lock ends right away. Alice lands on the **Single** home screen.
4. Bob is not asked. The next time Bob opens the app (or while it is open, within a few seconds), he sees: "**Alice ended your lock.**" Bob is then on the Single home screen.
5. Both histories get an entry (see "History" below).

### 2. Breaking up together
1. Alice taps **End lock together** on the Locked screen.
2. The app creates a breakup link and shows the share sheet, like an invite. Alice's Locked screen shows "**Waiting for Bob to agree**" with a countdown and **Cancel**.
3. Bob opens the link and sees: "**Alice wants to end your lock together.**" with **Agree** and **Not now**.
4. Bob taps **Agree** and confirms ("This ends your lock with Alice. This can't be undone.").
5. The lock ends for both. Both see "**You and Alice ended your lock together.**" and land on the Single home screen.
6. If Bob taps **Not now**, the lock continues. Alice sees "Bob didn't agree to end the lock together." She can still end it alone.

### 3. Locking again
After any breakup, both people are single and can lock with anyone right away, using the v1 invite flow. Locking with the same person again starts a **new** lock with its own history entry; the old one stays in history.

### 4. Profile page
Each user has a **Profile** page (a button on the home screen), showing:
- First and last name, phone number.
- Current status: **Single**, or **Locked with Bob since 12 March 2026**.
- **History**: every lock, newest first.
- **Delete account**, **Log out**.

In v2 you can only see your own profile. Seeing other people's profiles comes with search in Version 3.

### 5. History
Each lock you have had is one history entry:
- Who it was with, when it started, when it ended, how long it lasted.
- How it ended, worded from your side:

| What happened | Alice (who ended it) sees | Bob sees |
| --- | --- | --- |
| Alice ended it alone | "You ended the lock with Bob." | "Alice ended the lock with you." |
| Both agreed | "You and Bob ended the lock together." | "You and Alice ended the lock together." |

Deleting your account while locked ends the lock first, as a breakup by you (see "Deleting your account"), so Bob sees "Alice ended the lock with you."

The current lock (if any) appears at the top as "Locked with Bob · since 12 March 2026".

If the other person later deletes their account, your entry stays but shows "**a deleted account**" instead of their name. Your history is yours. Their name is gone.

### 6. Deleting your account
1. On the Profile page, the user taps **Delete account**.
2. If they are locked, they are told first: "Deleting your account ends your lock with Bob. Bob will be told." **(default)** Deleting counts as ending the lock alone.
3. They choose:
   - **Delete in 30 days** (free). The account is scheduled for deletion.
   - **Remove now**. Everything is removed immediately. This will be a paid option later; in v2 it is accepted without payment.
4. Confirmation: "This deletes your account, your history and all your data. You can create a new account with this phone number later."

**While deletion is pending (the 30 days):**
- The user can still log in. The app shows a banner: "Your account will be deleted on 14 January. **Cancel deletion**."
- **Cancel deletion** keeps the account exactly as it was.
- The profile still exists and the history is kept.
- **(default)** The user cannot send or accept invites while deletion is pending. They must cancel deletion first. (Otherwise they could start a new lock that the deletion would end days later.)
- Any open invite or breakup link from them is cancelled when they request deletion.

**When the account is removed** (day 30, or right away with Remove now):
- The account, its history, its invites and all its logs are gone. They are logged out on every device.
- The phone number is free again: the same person can sign up as a brand-new account with an empty history.
- Other people's history entries that mention them now say "a deleted account".

## Edge cases v2 must handle

### Breakup timing
- **Both tap End lock at the same moment:** only one breakup happens. The first request wins and is recorded as "ended by" that person. The second sees "Your lock has already ended." and the Single screen.
- **Alice ends the lock alone while her "End lock together" link is waiting:** the link closes. Bob opening it sees "This link is no longer valid."
- **Bob ends the lock alone while Alice's "together" link is waiting:** same; Bob's solo breakup is what is recorded.
- **Bob agrees to the "together" link at the same moment Alice ends it alone:** only one breakup happens, whichever is first.

### Breakup links
- A breakup link works **only for the partner** in that lock. Anyone else who opens it sees "This link isn't for you."
- It expires after **24 hours**, like an invite. Opening it after that: "This link has expired."
- Opening it after the lock has already ended: "This lock has already ended."
- Logged out: log in first, then land back on the link (same as invites).
- One open breakup link per lock at a time. Creating a new one cancels the old one.

### Being told
v2 has no push notifications. The person whose lock ended learns it from the app:

| Situation | What Bob sees |
| --- | --- |
| Bob opens the app after Alice ended the lock | "Alice ended your lock." once, then the Single screen |
| Bob is looking at the Locked screen when it happens | Within a few seconds, the same message |
| Bob is offline for weeks | The same message the next time he opens the app |

The message is shown **once**. After that, the event is in Bob's history.

### Deletion
- Requesting deletion twice does nothing new. The date stays the same.
- "Remove now" while a 30-day deletion is pending removes everything immediately.
- Logging in with a removed account's phone number says the account doesn't exist (same as a wrong number), and **Create account** works with that number.

### Locking again
- Re-locking the same person right after a breakup is allowed and creates a new lock and a new history entry.
- All v1 rules still apply: one active lock per person, first accept wins.

## What v2 builds (product view)

### Screens
- **Locked home:** add **End lock** and **End lock together**, and the "waiting for Bob to agree" state.
- **Breakup link screen:** Agree / Not now, plus every "can't use this link" message.
- **Lock-ended message:** "Alice ended your lock." / "You and Alice ended your lock together."
- **Profile:** name, phone, status, history, Delete account, Log out.
- **Delete account:** the choice (30 days / Remove now), confirmation, and the pending-deletion banner with **Cancel deletion**.

### Must-have tests
- Either person can end the lock alone; the other is told exactly once.
- Both end at the same moment: exactly one breakup, one "ended by".
- "Together" link: only the partner can use it; expired, cancelled and already-ended links are refused.
- History wording is correct for each side and each way of ending.
- Locking again (with someone new, and with the same person) works after a breakup.
- Deletion: cancel within 30 days restores everything; removal deletes the account and its data; the phone can sign up again; the ex's history shows "a deleted account".
- While deletion is pending, invites can't be sent or accepted.

## Known gaps in v2 (accepted for now)

- **"Remove now" is free.** It becomes paid later. Whether charging for faster deletion is allowed is still being researched (privacy laws such as GDPR expect deletion to be free); decide before turning payment on.
- **No push notifications:** the ended-lock message appears when the app is opened. Push comes in Version 4.
- **No password reset:** still waits for SMS verification (Version 3).
- **History is private:** only you see your history in v2. Public profiles and search come in Version 3, after phone verification, with privacy rules decided then.

## Roadmap after v2

- **Version 3, Trust:** SMS phone verification, password reset, search by phone number, view other people's profiles and history (privacy rules to decide).
- **Version 4, App Store ready:** push notifications, invite and breakup links that work without the app installed, payments (including paid immediate removal), store release.
- **Later:** vault, ledger, the optional "Verified Lock" ID upgrade.
