# Project Lock: mobile app

Expo (SDK 58) + React Native + Expo Router. It talks to the FastAPI backend in `../project-lock-backend`.

What the app does in Version 1: [versions/version1.md](../versions/version1.md). API contract: [technical-doc/api.md](../technical-doc/api.md).

## Run it

1. Start the backend (see its README): `docker compose up -d` in `project-lock-backend`. Check http://localhost:8000/health.
2. Install and start the app:

   ```bash
   npm install
   npx expo start
   ```

   Then press `w` (web), `a` (Android emulator) or `i` (iOS simulator), or scan the QR code with Expo Go.

3. **Where the app looks for the backend.** Nothing to set up. In development the app calls port 8000 on the computer it was loaded from, so a **real phone** works as long as it is on the **same Wi-Fi** as your computer. Web uses `localhost:8000`. To point at another backend, set `EXPO_PUBLIC_API_URL` in `.env` (see `.env.example`) and restart `npx expo start`.

   If the phone says "Can't reach the server": check both devices are on the same Wi-Fi, and that Windows Firewall allows port 8000 (on a network marked *Public*, Windows blocks incoming connections by default).

## Notifications (Version 4)

Push notifications only work in a **development build on a real phone**: not in Expo Go, not on the web, not in a simulator. The rest of the app works the same without them (screens still refresh by themselves).

How it fits together: home asks "Turn on notifications?" once; when allowed, the app gets this phone's Expo push token and sends it to the backend (`PUT /me/push-token`). Log out sends it again so the backend forgets the phone. A notification arriving refreshes the screen; tapping one opens home. Code: `src/notifications/`.

To try it on your phone (one-time setup, needs an Expo account; the project is already linked to EAS):
1. **Android:** create a free Firebase project, add an Android app with package `com.danhtrinhan.projectlock`, and upload its FCM credentials to EAS (`npx eas-cli credentials`, Android, "Google Service Account"). Expo's guide: "Push notifications setup". **iPhone:** needs an Apple Developer account ($99/year); EAS creates the push key for you during the build.
2. Build and install a development build: `npx eas-cli build --profile development --platform android` (or `ios`), then install it from the link EAS prints.
3. Start the app server as usual (`npx expo start`) and open the project in the development build.
4. Log in, tap **Turn on**, and have someone accept your invite.

## Photos (Version 4)

Profile photos are picked with `expo-image-picker` (library or camera, cropped square) and sent to `PUT /me/photo` as the file itself. The backend gives back short-lived links (`/photos/...?expires=...&sig=...`); `src/photos/source.ts` adds the API address. Tests replace the picker with `__tests__/support/fake-photos.ts`. On a real phone, the first "Take a photo" asks for camera access; the photo library needs no permission on recent iOS and Android.

## Together (Version 5)

Only while locked, from the locked home:
- **Right now** card: your partner's status and yours. `/mood` is the picker. The choices are in `src/lib/together.ts` and must match the backend's `app/core/together.py`; the API types reject unknown keys.
- **🎁 Wishlists** (`/wishlist`, `/wish-edit`): your partner's tab with "I'll get this" (only you see it), and yours.
- **📝 Our list** (`/our-list`): shared plans that you tick off together.

Data hooks: `src/hooks/use-together.ts`. A notification arriving refreshes everything, so the other person's changes show up without pulling.

## Checks

```bash
npm run typecheck   # TypeScript
npm run lint        # ESLint
npm test            # Jest (no backend or phone needed)
```

Run all three before opening a pull request.

## When the backend API changes

Types for every request and response are generated from the backend, so the app cannot silently drift from it:

```bash
npm run api:types   # with the backend running; rewrites src/api/schema.d.ts
npm run typecheck   # shows every place the change breaks
```

Never edit `src/api/schema.d.ts` by hand.

## How the code is organized

```
src/
├── app/                  # screens (Expo Router: every file is a route)
│   ├── _layout.tsx       # providers + which screens exist when signed in / out
│   ├── (auth)/           # welcome, sign-in, sign-up (form, then code), forgot-password (only when signed out)
│   ├── (app)/            # the app (only when signed in)
│   │   ├── (tabs)/       # Home (Single or Locked), Look up, Profile: the three tabs
│   │   └── …             # screens that open over the tabs: mood, wishlist, our-list, delete-account…
│   ├── invite/[token].tsx  # opened from an invite link; works signed in or out
│   ├── breakup/[token].tsx # opened from an "end it together" link; same idea
│   └── +native-intent.tsx  # normalizes incoming links (projectlock://invite|breakup/<token>)
├── api/
│   ├── client.ts         # fetch wrapper: token header, errors, refresh-once-and-retry
│   ├── endpoints.ts      # one function per endpoint
│   ├── types.ts          # friendly names for the generated types
│   └── schema.d.ts       # GENERATED from the backend (npm run api:types)
├── auth/
│   ├── auth-context.tsx  # signed in or out; signIn / signUp / signOut
│   └── token-storage.ts  # keychain on phones (token-storage.web.ts: localStorage on web)
├── components/ui/        # Screen, Button, TextField, Notice, Card, AppText/Title, Avatar, Sticker
├── components/deletion-banner.tsx  # "will be deleted on …" + Cancel deletion (home and profile)
├── components/code/      # CodeField, ResendCode (countdown): shared by every code screen
├── components/home/      # SingleHome (invite + waiting), LockedHome (+ ending it), LockEndedNotice, VerifyPhone, NotificationPrompt
├── hooks/                # useMe (GET /me), use-invites, use-breakups (ending a lock, history), use-account, theme hooks
├── links/                # invite/breakup link parsing; the link remembered across sign-in
├── notifications/        # push token, permission, the "Turn on notifications?" card logic (v4)
├── lib/                  # small helpers (API errors to form errors, time labels, lock wording)
└── constants/theme.ts    # the Sketchbook look: colors, fonts, spacing
__tests__/
├── support/              # fake backend (fake-api.ts), fake phone notifications, in-memory token storage, setup
├── api/                  # API client tests
└── screens/              # the real app rendered with a fake backend
```

### Things worth knowing

- **Login sessions.** The access token lasts 15 minutes. When a request gets `401 INVALID_TOKEN`, `client.ts` refreshes once and retries. Requests that expire together share one refresh, because sending the same refresh token twice makes the backend log the user out everywhere (it looks like theft).
- **Screens per login state.** `_layout.tsx` uses `Stack.Protected`: while signed out the app screens do not exist, and vice versa. Navigating to a missing screen redirects.
- **Server data** (`/me`, invites) is fetched and cached with TanStack Query. Errors from the server are `ApiError` with the backend's stable `code` (for example `PHONE_TAKEN`). Screens switch on the code, never on the message text.
- **Invite and breakup links.** A link opened while logged out is remembered in memory (`src/links/pending-link.ts`); after sign in or sign up, home sends the user back to it.
- **No push yet, so the app asks.** While an invite or an "end together" request is pending, the app checks its status every 3 seconds and stops once it is answered. While locked, it re-checks `GET /me` every 3 seconds so "Alice ended your lock." appears within seconds. That message is shown once, then dismissed on the server.
- **Share link** only exists on the device that created the invite (the server stores a hash of the token). After an app restart the waiting screen offers "Get a new link" instead.
- **Phone codes (no real SMS yet).** Signup, "Forgot password?" and verifying an older account ask for a code. Nothing is texted: the code is the backend's `VERIFICATION_FIXED_CODE` (in the backend `.env`). Accounts made before v3 see only "Verify your phone number" on home until they enter it, because the server refuses everything else until then.
- **Tabs** (`(app)/(tabs)/_layout.tsx`, bar in `ui/paper-tab-bar.tsx`): Home, Look up, Profile (versions/version5.md, "Tabs"). Every other app screen sits in the `(app)` stack above them, so it covers the tab bar. The bar hides itself while the account must verify its number. `Screen` leaves the phone's bottom gap to the tab bar when there is one.
- **Look someone up** (`(app)/(tabs)/lookup.tsx`): by full phone number; shows status and how long past locks lasted (`components/public-profile.tsx`, wording in `lib/duration.ts`). The number is URL-encoded, because a raw `+` in a URL means a space. "See what others see" on the profile opens it with your own number; since it's a tab that may already be open, it follows a new `phone` param while rendering.
- **The look: Sketchbook** (`src/constants/theme.ts`). Cream ruled paper (drawn by `Screen`), shaky pencil-ink outlines, a flat offset paper shadow, highlighter yellow for the main button, sticky notes with washi tape (`Card` tones, `ui/tape.tsx`). Dark mode is chalk on a dark page.
  - **Two fonts, one rule:** Caveat (handwriting) only for headings, names, short notes and stickers (`AppText` variants `display`, `title`, `heading`, `hand`); Nunito for everything people read. Long handwritten text is hard to read and breaks with large text sizes.
  - Screens use `AppText`/`Title` and the `ui/` components, so a change there reaches every screen. Both fonts are loaded in `src/app/_layout.tsx` before the splash screen hides.
  - **Pencil lines** are SVG (`react-native-svg`). `ui/pencil.tsx` has `Pencil`, a layer you put first inside a box: it measures the box and draws the paper, the flat shadow and a wobbly outline that runs a little past its start; `double` adds a fainter second pass. `PencilLine` draws an underline or a dashed divider. The shapes come from `src/lib/pencil.ts` (`boxPath`, `roundPath`, `linePath`).
  - **Same seed, same drawing.** Each shape takes a seed so it doesn't change every time the screen redraws. Buttons use their title, so "Save" always looks the same; other boxes get one from where they sit on the screen.
  - A box drawn with `Pencil` has no `borderWidth` or `backgroundColor` of its own: the drawing is the border and the paper. On the web the drawing layer is positioned, so it paints over anything inside the box that isn't: React Native's `View` and `Text` are positioned already, but a `TextInput` needs `position: 'relative'` (as in `TextField`) or the paper hides the typed text. Sticky notes (colored `Card` tones) and polaroids stay cut paper with straight edges and no outline.
  - Decorations (pencil drawings, tape, ruled lines) are hidden from screen readers and from taps.
- **Web** is for development convenience. Tokens are in `localStorage` there; on phones they are in the encrypted keychain.
