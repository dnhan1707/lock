# Version 3: Trust

Goal: build everything around proving your phone number (the code screens, verifying old accounts, password reset) and looking people up by their number. Users enter a code to verify their number, can reset a forgotten password the same way, and can see anyone's status and lock record by typing in their phone number.

**No real SMS in v3.** Every code is one **fixed code**, kept in the backend `.env` like a key (`VERIFICATION_FIXED_CODE`). Nothing is sent. Real SMS is the very last step of the project, after the app is polished (see "Real SMS later" below). Until then, verification only checks that the flow works; it does **not** prove anyone owns their number.

Builds on [Version 2](version2.md). Everything in v1 and v2 stays as it is.

**Not in v3:** sending real SMS, push notifications, links that work without the app installed, payments, store release. Changing your phone number, searching by name, hiding your profile.

Like v1 and v2, v3 uses **no outside services**.

Points marked **(default)** were not decided explicitly; they are the proposed behavior and can be changed.

## The ideas

- **Your number is verified.** Every account, old or new, must enter a code before using the app. With the fixed code this is a practice run; once real SMS is on, it will mean nobody can sign up with a number they don't own.
- **Look up, don't browse.** You can only find someone whose **full phone number** you already have. There is no searching by name and no list of users.
- **The record, not the gossip.** Anyone with your number sees whether you are single or locked, and how many locks you've had and how long each lasted. They don't see who those locks were with or who ended them.
- **No hiding.** Every verified account can be looked up. This is told clearly at signup.

## The main flows

### 1. Signing up (new)
1. Alice fills in the signup form as in v1: phone number, first and last name, password. Under the form: "**Anyone who has your phone number can see whether you're single or locked, and how long your past locks lasted.**"
2. She taps **Create account**. The app shows "**Enter the code we sent to +1 415 555 0100**". (In v3 nothing is sent; the fixed code works.)
3. She types the code. Her account is created and she is logged in.
4. **(default)** The account does not exist until the code is entered. Once real SMS is on, a number nobody verified can't block its real owner from signing up.

### 2. Verifying an existing account
People who signed up in v1 or v2 have never verified their number.
1. Bob logs in as usual with phone and password.
2. Instead of the home screen, he sees: "**Verify your phone number to keep using Project Lock.**" with **Send code**.
3. He enters the code and lands on his home screen. This happens once.
4. Until he verifies, he can't do anything else (no invites, no breakups, no search). He can log out. **(default)** His current lock is untouched; his partner sees nothing different.
5. **(default)** An unverified account still shows up in search, marked the same as everyone else. Otherwise an old account would look "single" to searchers just because it hasn't logged in since v3.

### 3. Forgot password
1. On the login screen Alice taps **Forgot password?**
2. She enters her phone number and is asked for the code (the fixed code in v3).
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

## Codes

The flow is built exactly as it will work with real SMS: you **ask for a code**, then **enter it**. Only the code itself is fake.

| Rule | Value in v3 |
| --- | --- |
| The code | always the fixed code from `.env`. **(default)** Upper or lower case both work. |
| Code expires after | 10 minutes after asking for it |
| Wrong tries per code | 5, then the code stops working: "Too many tries. Get a new code." |
| Resend | allowed after 30 seconds; it starts a fresh 10 minutes and 5 tries |

The fixed code is a backend setting (`VERIFICATION_FIXED_CODE` in `.env`), not written into the code or the app. Empty switches codes off. The server refuses to start with it set in production.

## Search rules

- Only **verified** users can search. **(default)**
- Searches are limited per user: **(default)** 30 per hour. This stops someone from trying every number to copy the whole user list.
- Accounts with deletion pending still show up (the profile still exists, as in v2). Removed accounts don't.
- History counts include every lock the person has had, including ones with people who later deleted their account.
- A lock that's still going shows only as the status, not in "past locks".

## Real SMS later

Real SMS is the **last step of the whole project**, after the app is polished and just before real users. Then:
- The fixed code is turned off. Codes become random 6-digit numbers sent by text.
- The provider is planned to be **Bird** (bird.com, formerly MessageBird). Its Verify product has no fee of its own: you pay only per SMS. To check then: whether Verify is available on the account, the price per SMS in our users' countries, and US sending registration (10DLC or toll-free).
- Sending limits are added: at most 5 codes per hour per number, and a limit per device or network. These protect against "SMS pumping" (bots triggering codes to expensive numbers), a known way apps get large bills.
- Bird keys go in the backend `.env`, never in the code or the app.

v3 is built so this step is small: the backend asks for codes through one piece ("send a code to this number"). In v3 that piece sends nothing; later it calls Bird.

## Edge cases v3 must handle

- **Two people sign up with the same number at the same time:** only the one who enters the code first gets the account. The other sees "This number already has an account."
- **Someone signs up with your number but never enters the code:** nothing is created. You can sign up normally.
- **Code entered after it expired:** "This code has expired. Get a new code."
- **Resend:** a new request makes the old one stop working (it matters once codes are random).
- **Typing the number differently** (`(415) 555-0100`, `+1 415 555 0100`): same person, same as login.
- **Unverified user's partner ends the lock:** works as in v2; the unverified user sees the message after verifying.
- **Password reset while deletion is pending:** allowed; the pending deletion stays.

## What v3 builds (product view)

### Screens
- **Signup:** the privacy notice, then the code screen.
- **Code screen** (shared by signup, verifying, and password reset): code input (letters now, digits once real SMS is on), resend with countdown, every error message.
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
- Only the configured code works, and only after asking for a code; with the setting empty, no code can be asked for.

## Known gaps in v3 (accepted for now)

- **Verification proves nothing yet.** Anyone who knows the fixed code can sign up with any number, and can **reset anyone's password** if they know the number. Fine while the app runs only on your laptop. **The app must not be put online for real users until real SMS is on**, or the fixed code is at least switched off and password reset is turned off.

- **Can't change your phone number.** If you lose your number, you lose the account. Comes later.
- **No hiding:** a deliberate choice. Revisit only if it causes real harm.
- **"Remove now" is still free.** Payment is Version 4.

## Roadmap after v3

- **Version 4:** push notifications, invite and breakup links that work without the app installed, payments (including paid immediate removal).
- **Polish:** the frontend's look and feel.
- **Last, before store release:** real SMS (Bird), then the app stores.
- **Later:** vault, ledger, the optional "Verified Lock" ID upgrade, changing your phone number.
