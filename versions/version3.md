# Version 3: Trust

Goal: a phone number on Project Lock now **really belongs** to the person using it, so you can look someone up by their number and trust what you see. Users prove their number with an SMS code, can reset a forgotten password the same way, and can see anyone's status and lock record by typing in their phone number.

Builds on [Version 2](version2.md). Everything in v1 and v2 stays as it is.

**Not in v3:** push notifications, links that work without the app installed, payments, store release (all Version 4). Changing your phone number, searching by name, hiding your profile.

v3 is the first version that uses an **outside service**: an SMS provider sends the codes. The planned provider is **Bird** (bird.com, Verify). See "SMS provider" below.

Points marked **(default)** were not decided explicitly; they are the proposed behavior and can be changed.

## The ideas

- **Your number is proven.** Nobody can sign up with a number they don't own. Every account, old or new, must verify its number before using the app.
- **Look up, don't browse.** You can only find someone whose **full phone number** you already have. There is no searching by name and no list of users.
- **The record, not the gossip.** Anyone with your number sees whether you are single or locked, and how many locks you've had and how long each lasted. They don't see who those locks were with or who ended them.
- **No hiding.** Every verified account can be looked up. This is told clearly at signup.

## The main flows

### 1. Signing up (new)
1. Alice fills in the signup form as in v1: phone number, first and last name, password. Under the form: "**Anyone who has your phone number can see whether you're single or locked, and how long your past locks lasted.**"
2. She taps **Create account**. The app sends a 6-digit code to her phone by SMS and shows "**Enter the code we sent to +1 415 555 0100**".
3. She types the code. Her account is created and she is logged in.
4. **(default)** The account does not exist until the code is entered. A number nobody verified can't block its real owner from signing up.

### 2. Verifying an existing account
People who signed up in v1 or v2 have never verified their number.
1. Bob logs in as usual with phone and password.
2. Instead of the home screen, he sees: "**Verify your phone number to keep using Project Lock.**" with **Send code**.
3. He enters the code and lands on his home screen. This happens once.
4. Until he verifies, he can't do anything else (no invites, no breakups, no search). He can log out. **(default)** His current lock is untouched; his partner sees nothing different.
5. **(default)** An unverified account still shows up in search, marked the same as everyone else. Otherwise an old account would look "single" to searchers just because it hasn't logged in since v3.

### 3. Forgot password
1. On the login screen Alice taps **Forgot password?**
2. She enters her phone number and gets a code by SMS.
3. She enters the code and picks a new password.
4. She is logged in. **(default)** She is logged out on every other device.
5. If the number has no account, the screen still says "If this number has an account, we sent a code." so nobody can use this screen to check who is signed up. (Search already answers that question for people who have the number; this just avoids a second, unlimited way to ask.)

### 4. Looking someone up
1. On the home screen there is a **Look someone up** button.
2. Alice types a phone number, in any common format, and taps **Search**.
3. If the number has an account she sees their profile:
   - First and last name.
   - Status: **Single**, or **Locked since 12 March 2026**. **(default)** Their partner's name is not shown.
   - **Past locks**: how many, and how long each lasted, newest first, e.g. "4 months", "2 weeks", "1 year 2 months".
4. If not: "**No one on Project Lock has this number.**"
5. Looking up your own number shows what others see, with a note: "This is what others see."

**What a searcher never sees:** who the past or current partners were, who ended a lock, how a lock ended, exact start and end dates of past locks, or the person's phone number written back to them.

### 5. Your own profile
Unchanged from v2, plus a line under your status: "**Anyone with your number can see your status and how long your past locks lasted.**" with **See what others see**.

## SMS codes

| Rule | Value |
| --- | --- |
| Code length | 6 digits |
| Code expires after | 10 minutes |
| Wrong tries per code | 5, then the code stops working: "Too many tries. Get a new code." |
| Resend | allowed after 30 seconds |
| Codes per phone number | **(default)** at most 5 per hour |
| Codes per device or network | **(default)** a limit too, so one person can't send codes to thousands of numbers |

The limits matter for money as well as safety: every SMS costs us, and "SMS pumping" (bots triggering codes to expensive numbers) is a known way apps get large bills.

## Search rules

- Only **verified** users can search. **(default)**
- Searches are limited per user: **(default)** 30 per hour. This stops someone from trying every number to copy the whole user list.
- Accounts with deletion pending still show up (the profile still exists, as in v2). Removed accounts don't.
- History counts include every lock the person has had, including ones with people who later deleted their account.
- A lock that's still going shows only as the status, not in "past locks".

## SMS provider

**Bird** (bird.com, formerly MessageBird) is the planned provider:
- Its Verify product has no fee of its own: you pay only for each SMS sent. Twilio Verify charges about $0.05 per verification on top of the SMS.
- Before we rely on it, check: whether Verify is generally available in your account, the price per SMS in the countries your users are in, and what registration US sending needs (10DLC or toll-free).

How it's built so the choice is cheap to change:
- The backend talks to SMS through one small piece ("send a code to this number"). Bird is one version of it. Switching to Twilio or another provider later means writing one new piece, not changing the app.
- **In development and tests, no SMS is sent.** The code is printed in the backend log, so you can test on your laptop for free.
- The Bird keys go in the backend `.env`, never in the code or the app.

## Edge cases v3 must handle

- **Two people sign up with the same number at the same time:** only the one who enters the code first gets the account. The other sees "This number already has an account."
- **Someone signs up with your number but never enters the code:** nothing is created. You can sign up normally.
- **Code entered after it expired:** "This code has expired. Get a new code."
- **Resend:** a new code makes the old one stop working.
- **Typing the number differently** (`(415) 555-0100`, `+1 415 555 0100`): same person, same as login.
- **Unverified user's partner ends the lock:** works as in v2; the unverified user sees the message after verifying.
- **Password reset while deletion is pending:** allowed; the pending deletion stays.

## What v3 builds (product view)

### Screens
- **Signup:** the privacy notice, then the code screen.
- **Code screen** (shared by signup, verifying, and password reset): 6-digit input, resend with countdown, every error message.
- **Verify your number** (for existing accounts).
- **Forgot password:** phone, code, new password.
- **Look someone up:** phone input, the result profile, "no one has this number".
- **Profile:** the privacy line and **See what others see**.

### Must-have tests
- No account exists before the code is entered; a wrong, expired or used code is refused.
- The try limit and the per-number send limit hold, including when many requests arrive at once.
- Existing unverified users can log in but can't use anything until they verify.
- Password reset works, logs out other devices, and doesn't reveal whether a number has an account.
- Search finds by any format of the number; shows status and durations only; never leaks partner names, who ended a lock, or dates of past locks.
- Search is limited per user and closed to unverified users.
- No real SMS is sent in tests or development.

## Known gaps in v3 (accepted for now)

- **Can't change your phone number.** If you lose your number, you lose the account. Comes later.
- **No hiding:** a deliberate choice. Revisit only if it causes real harm.
- **"Remove now" is still free.** Payment is Version 4.
- **Bird's details are not confirmed yet** (availability, price per country, US registration). Checked before we turn real SMS on; the app works in development without it.

## Roadmap after v3

- **Version 4, App Store ready:** push notifications, invite and breakup links that work without the app installed, payments (including paid immediate removal), store release.
- **Later:** vault, ledger, the optional "Verified Lock" ID upgrade, changing your phone number.
