# Nummo

A personal expense tracker for the web. You record expenses, organise them by category, manage subscriptions and
recurring payments, and follow your spending on the Analysis page. Built with Expo / React Native Web, React Native
Paper and strict TypeScript; an Android app wraps the published site.

The interface is available in Italian and English. The technical guides in [`docs/`](docs/README.md) are in Italian.

## Two modes: Standard and Advanced

On first launch Nummo asks where to keep your data. The choice is stored in this browser and can be changed from
**menu → Storage and backup → Change mode**.

| | **Standard** (recommended) | **Advanced** (Firebase BYOF) |
| --- | --- | --- |
| For | Anyone who wants to use the app right away | Anyone who has, or wants to create, their own Firebase project |
| Account | **None**: you go straight in | The Google account of the project owner |
| Where data lives | In the device's browser (IndexedDB) | In Cloud Firestore, in your own project |
| Offline | Everything works (once the app is open) | Reads from the cache and new expenses marked «Waiting to be sent»; edits and backups need the network |
| Several devices | **No**: each device has its own archive | Yes, through Firestore sync |
| Backup | JSON file exported by hand, with an optional reminder | JSON file (Firestore is not a backup) |
| Setup | Nothing for the user | Firebase project, rules and owner (below) |

The two modes have **separate archives**. Changing mode copies, moves and deletes nothing: the other mode's data stays
where it is and is still there when you switch back. To bring data across, use Advanced mode (the only one that can
reach both archives): **menu → Storage and backup → From device to Firebase** or **From Firebase to device**. Only
what is missing is added, with a summary before anything is written; categories with the same name (for example the
five defaults) are merged. You can also export a JSON backup and import it after switching. Nummo **is not a
service**: there is no central server and no shared database, in either mode.

### Using Nummo without an account (Standard)

1. Open the app and choose **Standard → Start now**. No sign-up, sign-in or Firebase is needed.
2. Five default categories are created on first launch; from there you record expenses, subscriptions, funds and lists.
3. Protect your data: **menu → Storage and backup → Download backup (JSON)** and keep the file outside the browser
   (for example on Google Drive: Nummo does not connect to Drive, you save the file yourself).
   The **Backup reminder** (menu → Notifications) reminds you when your data has changed.

**The data exists only on that device and in that browser.** It is lost if you clear the site's data or your history
with «cookies and site data», uninstall the installed app or reset the device, use private browsing (the archive
disappears when the window closes, or is not available at all) and, on some browsers, when storage runs out or the
site is not opened for a long time (Safari deletes the data of sites unused for a few weeks, unless the app was added
to the Home screen). Another browser or another profile on the same device is a different archive.
Nummo asks the browser to make the archive persistent (once it holds data, at most every 30 days; some browsers, such
as Firefox, show a prompt). **Storage and backup** shows the outcome: «Local archive protected», «Extra protection not
active» or «Protection not available». It is a request, not a guarantee, and it does not replace a backup.

**Delete all expenses** (Storage and backup, both modes) deletes every expense and subscription after a confirmation
that offers to download a full JSON backup first (never automatically); categories, funds, movements, lists,
templates and merchants stay.

**Recovery**: on a new or wiped device choose Standard, then **Storage and backup → Import backup (JSON)**. Without a
backup, lost data cannot be recovered: nobody else has a copy.

### Notifications

From the account menu, **Notifications** (below Settings). Nummo uses **system notifications only**: it shows no
in-app alerts.

- **System notifications** (Web Push, **even with the app closed**) are turned on per device with «Turn on system
  notifications», which asks for the browser's permission. They need a small delivery service (Cloudflare Workers on
  the free plan is recommended) and the variables `EXPO_PUBLIC_NUMMO_PUSH_URL`/`EXPO_PUBLIC_NUMMO_PUSH_KEY`: setup,
  privacy, compatibility (iPhone only with Nummo on the Home screen) and tests are in
  [docs/notifiche-push.md](docs/notifiche-push.md). The service receives only reminder times, never amounts or
  descriptions. In the Android app (0.3.0) the same notifications are scheduled by the app on the phone, without the
  delivery service. The test buttons («Send test notification», «Test with Nummo closed») have been hidden since
  21 November 2026; for debugging, turn them back on with `pushTests` in
  `src/features/notifications/NotificationsPage.tsx`.
- Without system notifications (turned off, unsupported browser, deployment without the service) no reminder or
  summary arrives; the Notifications page says so.

Preferences and state stay in the browser (`nummo.notifications.v1`, plus per-archive state
`nummo.notifications.v1.<local|UID>`; `nummo.push.v1` only remembers the last time the schedule was sent).

Each reminder has its own switch, with no master switch; with system notifications on, it arrives whether the app is
open or closed.

- **Backup reminder** (Standard only; on by default, weekly; also every 14 days or monthly): arrives when the interval
  since the last backup has passed **and** the data has changed since then. Tapping it opens the Notifications page with
  «Export backup» (JSON export) and «Remind me in 3 days». Every download of the full backup, including from Storage and
  backup, counts as a backup: the browser does not report whether the file was actually saved and Nummo does not ask.
  There is no such reminder in Advanced: the data is in Firestore and the JSON backup remains a manual choice.
- **Spending summary** (both modes; on by default, weekly): at the end of each period (Monday–Sunday week, 14-day
  blocks, calendar month) a notification opens the Notifications page with the total, the number of expenses, the top
  category and the range. Only one-off expenses already made are counted: **subscriptions and their payments are
  excluded**. No notification when the period has no expenses; after a long absence only the last completed period.
- **Notification time** (Notifications → «Notification time»): Morning (9:00, default), Lunch (13:00), Evening (19:00)
  or an hour of your choice between 7 and 22, on the clock of the device's time zone or of one chosen in Settings (24- or
  12-hour, also chosen there); it applies to backup, summary and renewals.
- **Subscription renewals** (both modes; on by default): a notification at the chosen time on the day before an active
  subscription renews («A subscription renews on …»), which opens Outgoings → Subscriptions. The push service receives
  only the renewal date, never the name or amount; it holds one at a time, and the next is scheduled when the app sends
  the times again (on every launch and change). No notification for renewals that are already too close.

On first launch, when a reminder is turned back on or the summary frequency changes, counting starts from that moment:
no immediate notification for time already passed. A reminder that was dismissed or postponed does not come back, not
even in other tabs.

Note: `build:cloud` currently still requires the four Firebase variables, so the published site offers both modes;
choosing Standard never contacts Firebase.

## The BYOF model (Advanced mode)

Every installation uses **your own** Firebase project (Google Authentication + Cloud Firestore) and, if you like, your
own Firebase Hosting. The data stays in your database; only the Google account whose UID is written in `config/owner`
can read and write it. The project's costs, quotas, backups and security are your responsibility (see
[Security](#security-and-responsibility)). Two routes:

- **Connect your Firebase from the app**, without installing anything: in Advanced, «Use your own Firebase project»
  (sign-in screen) or «Connect your Firebase» («This Nummo is private» screen) walk you through the Console and ask for
  the `firebaseConfig` block, saved only in that browser (`nummo.firebaseConfig.v1`). After the first sign-in, «Last
  step» shows the UID to write in `config/owner`. Details in [docs/firebase-personale.md](docs/firebase-personale.md).
- **Install your own copy**: see [Installation](#installation) and [Publishing](#publishing).

## Features

- **Receipt scanning** in New expense, optional and off by default: turned on from the **Receipts** page of the account
  menu («Receipt analysis with AI»), where you choose the service (Claude, OpenAI or Google Gemini), your personal API key
  and the model; while it is off the «Scan receipt» button does not appear. The AI proposes amount, date, description,
  merchant and category for you to check before saving. The key is stored only in this browser (one per service) and
  the photo is sent to the chosen service only after your consent. No on-device reading. When you save the expense, the
  data read (merchant, date, total, products and discount, never the photo) stays in **Receipts**, linked to the
  expense: you can look it up there, delete it on its own or with the expense, and it is part of the JSON backup
  (version 12).
- **New expense** with amount, date, description, category and an optional **Merchant** (suggestions from merchants
  already used, most frequent and recent first; «amazon» and «AMAZON» are the same merchant; a **Merchants** page in the
  account menu to rename, merge or delete them, removing them from expenses); **Outgoings**, with the **Expenses** and
  **Subscriptions** views, search, filters, a «< month >» bar (Expenses shows the chosen month), editing and deletion.
- **Link to fill in New expense** (see [below](#link-to-fill-in-new-expense)): an address such as
  `…/#nuova?importo=12,50&descrizione=Bar` opens New expense with the fields already filled, for a phone automation
  after a payment; it is only ever saved with «Save».
- **Subscriptions** weekly, monthly and yearly, with free trials, price changes, cancellation/reactivation and future
  frequency changes that keep the payments already due.
- Customisable **Categories**, with 39 icons in three styles, and **Analysis** with totals and charts.
- Optional **Funds and budgets**: a fund is a group of expenses (name, colour, icon) with an optional monthly top-up
  and monthly budget; the Funds page shows the month's budgets, «Add»/«Transfer» for funds with a balance and, when you
  open a fund, only the month's totals (additions, transfers, top-ups, spent). No balance figure is shown.
- **Templates** (optional, from the account menu): ready-made expenses (description, amount, optional merchant,
  category and fund) to pick with the «Template» button at the top of New expense (next to «Scan receipt») to fill it
  in at once. Off by default; turned on from the Templates page. Included in the JSON backup since version 11.
- **Shopping lists** with a checklist, a manual total and one expense recorded per shopping trip.
- **Storage and backup**, from the account menu: where the data is, local protection, mode change; CSV for viewing and
  for importing one-off expenses (Excel/LibreOffice, with the final «Fund» and «Merchant» columns) and the v12 JSON
  backup (with templates and scanned receipts), the only restore format, with readers for earlier versions.
- Light/dark theme, customisable colours and three styles for category icons (minimal, coloured or pixel art); layouts
  for phone, tablet and desktop.
- Short vibration, **only in the Android app** (no vibration in the browser), always at the same strength: when
  tapping the bottom bar, the Analysis charts (blocks, donut and legend rows), «Save» and «Create», and when switching
  between Expenses and Subscriptions and changing the recurrence; on by default and can be turned off in
  **Settings → Features → Vibration**. It follows Android's «Haptic feedback» and also works in silent and Do Not
  Disturb.
- Android (and browser) **Back** button: closes the open dialog or menu, otherwise returns to the previously visited
  page, one step at a time; it leaves the app only from New expense with no earlier pages and nothing open.
- **Settings → App lock**: Nummo asks for fingerprint, face or the device PIN on launch and when you come back after
  the chosen time (immediately, 1, 5 or 15 minutes). It hides the data on screen; it does not encrypt it. If you cannot
  unlock: in Advanced, sign out and sign in again with Google; in Standard, turn it off with the **Nummo PIN** (6 digits)
  chosen when you turned it on (with a lock turned on earlier, without a PIN, a confirmation is enough until you set the
  PIN from the same card). Like the lock, the PIN is a deterrent: it stays only in the browser as a salted
  PBKDF2-SHA-256 hash.
- Standard mode: **Settings → Profile picture** for the menu button, with one of five suggested avatars or your own
  photo (it stays on the device and is not part of the backup).
- Interface in Italian and English: **Impostazioni → Lingua / Settings → Language**, from the account menu or from the
  gear icon before signing in. The choice applies immediately and is saved in the browser; Italian by default. Names
  and descriptions of existing data are unchanged.
- Configurable **Notifications**: a reminder for the JSON backup (Standard), a periodic spending summary and a notice
  the day before a subscription renews, only as system notifications, even with the app closed (Web Push, with a
  delivery service to set up; app notifications in the Android app). No in-app alerts: where system notifications are
  not available, the Notifications page says so.
- **Terms of use** and **Privacy policy**, from the first screen and from **About**, in both languages.
- **Two storage modes**: Standard (on the device, no account, manual JSON backup) and Advanced (Firestore, with SDK
  sync). Web only; see the [limits](#installing-as-a-pwa).

### Link to fill in New expense

Add `#nuova?` to Nummo's address, followed by the fields to fill in, separated by `&`. The parameter names are Italian:

| Parameter | Example | Notes |
| --- | --- | --- |
| `importo` (amount) | `12,50`, `12.50`, `€ 1.234,56` | Currency symbols and spaces ignored; thousands separator recognised. |
| `descrizione` (description) | `Bar` | At most 100 characters, as in the field. |
| `esercente` (merchant) | `Bar Sport` | At most 30 characters, as in the field. |
| `data` (date) | `2026-11-24`, `24/11/2026` | Empty = today, as always. |
| `categoria` (category) | `Groceries` | Name of an existing category (case-insensitive); never created by the link. |
| `fondo` (fund) | `Home`, `Nessuno` | Name of an active fund, or `Nessuno` (none). |

Example: `https://<your site>/#nuova?importo=4,20&descrizione=Breakfast&esercente=Bar%20Sport&categoria=Groceries`
(spaces and special characters encoded as in any address: `%20` or `+` for a space).

- The link **only proposes**: it opens New expense, fills in the given fields (replacing what they held, leaving the
  others) and waits for «Save», with the usual validation. A value that cannot be used (unreadable amount, category or
  fund that does not exist, unknown parameter) is left out and a notice says so.
- It works in both modes; if sign-in or unlocking is needed first, the fields are filled right after. The address is
  cleaned as soon as it is read: reloading the page or going back does not fill it in again. The values stay on the
  device: no server receives them.
- **iPhone (Shortcuts):** personal automation «Transaction» (Wallet) → a «Text» action with the link, inserting the
  transaction's amount and merchant as variables → «Open URLs». **Android:** Tasker or MacroDroid, on the bank's
  notification, with an «Open URL» (or «Browse URL») action on the link. The link opens in the browser, not in Nummo's
  Android app (which does not receive external links): in Standard the browser's data and the app's data are separate
  archives.

Status: a personal project; Hosting releases are recorded in [HANDOFF.md](HANDOFF.md). Automated checks and checks in
emulated Chromium are distinct from tests on real devices, which are not complete yet.

## Requirements

| What | Details |
| --- | --- |
| Node.js | `^22.18`, `^24.3` or `^26` (preferably an LTS) and npm |
| Java | only for the local emulators (tested with Java 21) |
| Google account | only for Advanced mode (Firebase project and sign-in) |
| Firebase project | Authentication, Cloud Firestore and, to publish, Hosting. No Cloud Functions, service accounts or Blaze plan needed |

Hosting and Firestore have free quotas: check them in the Console and in the
[limits documentation](https://firebase.google.com/docs/firestore/quotas) rather than assuming they are unlimited.

## Installation

BYOF guide for Advanced mode and for publishing the site. Every step is required unless marked otherwise.

### 1. Local trial without Firebase (optional)

```sh
git clone <repository-URL> nummo
cd nummo
npm ci
npm run emulators        # terminal 1: local Auth and Firestore
npm run emulators:seed   # terminal 2, once they are running
npm run dev:demo         # demo with simulated accounts
```

The demo uses the fictitious project `demo-nummo` and ignores any real configuration. On the first screen choose
**Advanced** for the simulated accounts, or **Standard** for the on-device archive (the emulators are not needed).

### 2. Create the Firebase project

In the [Firebase Console](https://console.firebase.google.com):

1. Create a project and register a **Web** app (Project settings → Your apps).
2. **Authentication** → Sign-in method → enable **Google**.
3. **Firestore Database** → create the `(default)` database, **Standard** edition, choosing the region. Start in
   **production** mode, not test mode.
4. Copy the four `firebaseConfig` values: `apiKey`, `authDomain`, `projectId`, `appId`. They are public, not secrets.

### 3. Configure the variables

```sh
cp .env.example .env.local              # development (used by npm run dev)
cp .env.example .env.production.local   # production (used by build:cloud)
```

Fill in the four `EXPO_PUBLIC_FIREBASE_*` variables in both. Do not add `EXPO_PUBLIC_NUMMO_BACKEND` or `*_EMULATOR`
variables: the npm commands choose the environment, and the scripts stop if they find them. `.env*` files are ignored
by Git.

### 4. Publish the Firestore rules

```sh
npx firebase login
npx firebase deploy --only firestore:rules --project PROJECT_ID
```

`PROJECT_ID` is the `projectId` from step 2. The repository has no default project: the `--project` flag is always
required.

### 5. First sign-in and owner

1. Run the production app locally: `npm run build:cloud && npm run preview:cloud`.
2. Sign in with Google. Sign-in succeeds but data access is denied: this is expected, the owner is not set yet.
3. Console → Authentication → Users: copy your **UID** (not your email).
4. Console → Firestore → create the `config` collection, document `owner`, with a single string field `uid` equal to
   the UID.
5. Reload the app: you can now add an expense. Check with a second Google account that access is refused.

Details, reasons and development with real Google sign-in: [docs/firebase-personale.md](docs/firebase-personale.md).

## Publishing

Requires Hosting to be enabled in the project (Console → Hosting → Get started) and `npx firebase login`.

```sh
npm run deploy:hosting -- --dry-run            # build and checks, shows project and command, does not publish
npm run deploy:hosting -- --channel preview    # temporary URL (7 days), live site unchanged
npm run deploy:hosting                         # final site: https://PROJECT_ID.web.app
```

The script reads the project from `EXPO_PUBLIC_FIREBASE_PROJECT_ID` (`.env.production.local` or the shell), rebuilds
with `build:cloud` and publishes **Hosting only**. Always check the project in the `--dry-run` output.

**Domains for Google sign-in**: the project's `*.web.app` and `*.firebaseapp.com` domains are authorised by default.
Add the preview channel URLs and any custom domain in Authentication → Settings → Authorised domains.

**Access**: on desktop and phone just open the URL; in Standard you go straight in, in Advanced the owner account signs
in.

### Installing as a PWA

There is a manifest and icons, so from a mobile browser (e.g. Chrome on Android: ⋮ → «Install app» or «Add to Home
screen») you can add Nummo to the Home screen. Actual limits:

- The service worker (`sw.js`) serves system notifications and, offline, shows Nummo's «You're offline» page instead
  of the browser's; it does not cache the app or the data: **a cold start without network is not guaranteed**.
- In Advanced mode, with the app open and no network, you can add several expenses in a row: they stay on the device
  marked «Waiting to be sent» and are sent when the connection returns. Edits, deletions, backups and imports need the
  network.
- Installation and sign-in from the installed app have not yet been tested on real devices (iOS included).

## Development and updates

| Command | Environment | What it does |
| --- | --- | --- |
| `npm run dev:demo` | emulator | Fully local (`demo-nummo`), simulated accounts. Requires `emulators` and `emulators:seed` |
| `npm run dev` | hybrid | Starts or reuses local Firestore, then Expo; real Google sign-in from `.env.local` |
| `npm run check:hybrid` | hybrid | Checks the local endpoint before Expo; does not start Firestore or check the owner |
| `npm run build:cloud` | cloud | Production build in `dist/` with blocking checks |
| `npm run preview:cloud` | cloud | Serves `dist/` locally: uses the real project |
| `npm run check` | – | Typecheck, tests and demo build (`dist-demo/`, never to be published) |
| `npm run test:emulator` | emulator | SDK and Security Rules tests on local Auth/Firestore |
| `npm run test:hybrid` | emulator | Isolated tests of the runner's start-up, reuse, shutdown, persistence and failures |

With the four Firebase variables in `.env.local`, one command is enough:

```sh
npm run dev
```

The command reuses Firestore only if the Emulator Hub identifies it as belonging to the expected project; otherwise it
starts it with the data in `emulator-data/`. Ctrl+C waits for the export and stops only the services the command
started. Emulators that were already running stay up. The local project needs `config/owner`: once, from a second
terminal, `npm run emulators:seed:owner -- PROJECT_ID UID`. It is not copied from the cloud automatically. Details and
recovery of failed exports in [docs/firebase-personale.md](docs/firebase-personale.md).

To update your site: fetch the changes (`git pull`, `npm ci`), run `npm run check`, then `npm run deploy:hosting`.
**`deploy:hosting` does not publish the Firestore rules**: after an update that changes `firestore.rules`, run
`npx firebase deploy --only firestore:rules --project PROJECT_ID` by hand. Do not use `firebase deploy` without
`--only`.

Architecture and conventions: [AGENTS.md](AGENTS.md) and [docs/architecture.md](docs/architecture.md).

## Android app

`android/` contains an Android app that opens the published site in a WebView. It exists for two things a page in
Chrome cannot do: native-style vibration, which also works in silent and Do Not Disturb, and system bars in the app's
colour. Since version 0.2.0 it also offers **Advanced**, with the phone's Google sign-in, but only for the Firebase
project it is configured for (no «Connect your Firebase» in the app). Since 0.3.0 it also has **notifications**: the
same as the Notifications page, shown by the app itself at the chosen time, even when closed and without the delivery
service. Standard data in the app is separate from Chrome's: to move it, export a backup from the browser and restore
it in the app.

You need the Android SDK (`sdkmanager`: platform 36, build-tools) and JDK 17 or newer. In `android/local.properties`,
personal and ignored by Git:

```properties
sdk.dir=/path/to/Android/Sdk
nummo.url=https://PROJECT_ID.web.app/
# Advanced: the project's OAuth web client (client_type 3 of `firebase apps:sdkconfig ANDROID APP_ID`)
nummo.firebaseProject=PROJECT_ID
nummo.googleClientId=…apps.googleusercontent.com
```

For Google sign-in, register an Android app in the Firebase project with the package `app.nummo.android` and the
SHA-1 and SHA-256 fingerprints of your signing key (`firebase apps:create ANDROID`, then
`firebase apps:android:sha:create`).

A release needs your own signing key, also ignored by Git (`android/keystore.properties` with `storeFile`,
`storePassword`, `keyAlias`, `keyPassword`). **Keep a copy of it:** without the same key the app cannot be updated and
must be uninstalled, losing any data not saved in a backup.

```bash
cd android
./gradlew assembleRelease   # app/build/outputs/apk/release/app-release.apk, to install on the phone
./gradlew assembleDebug     # test against the local export: npm run build:demo, serve dist-demo on 127.0.0.1:8095, adb reverse tcp:8095 tcp:8095
```

The app always shows the published site: interface changes arrive with `npm run deploy:hosting`, without reinstalling.

Signed APKs are in the GitHub **Releases** of this public repository, one per app version, tagged
`android-v<version>` on the commit they were built from. Site releases have no tags.

### In-app updates (since 0.3.6)

The app checks the Releases on every launch (GitHub's public API, no token or backend) and, if there is a newer
version than the installed one, shows «Update available» with the release notes on top of the app: **it is not
mandatory** («Later» or Back close it) and it comes back on every launch until you update. Without network the check
stays silent and the app works normally. From the account menu → **About** → «Updates» you can check at once («Check for
updates») and read the notes of the latest versions («Release notes»). «Update» downloads the APK inside the app with a
progress bar, verifies it (the release's SHA-256, same package, higher version, **same signing key**) and hands it to
Android's installer, which always asks for confirmation; the first time Android also asks to allow Nummo to install
apps («Allow from this source»). Data is kept: an update preserves the app's archive. App 0.3.5 (and earlier) cannot
download by itself: its «Update» opens the release page on GitHub; 0.3.4 and earlier do not know their own version and
propose nothing.

For a release to be seen by the updater, publish it like this:

1. raise `versionCode` (always) and `versionName` in `android/app/build.gradle.kts`; the version is numeric only (for
   example `0.3.20`);
2. build with the **same key** (`./gradlew assembleRelease`) and rename the APK to `nummo-<version>.apk`;
3. compute the fingerprint: `sha256sum nummo-<version>.apk > nummo-<version>.apk.sha256`;
4. create the release, published (not a draft or pre-release) and marked «Latest», with the `android-v<version>` tag
   already pushed:
   `gh release create android-v<version> nummo-<version>.apk nummo-<version>.apk.sha256 --verify-tag --title "Nummo Android <version>" --notes-file notes.md`.

The release body (Markdown: `##` headings, lists, **bold**, `code`) is the text shown as «What's new». A release with
another tag, without `nummo-<version>.apk` or with a different file name is ignored. GitHub provides the APK's SHA-256
itself (`digest`); the `.sha256` file remains as a fallback. A release cannot make the app install an APK signed with
another key, or an older version: Android and the app refuse it.

## Security and responsibility

- **Standard**: data never leaves the device, except for the backup files you export. Anyone using that browser can see
  it: there is no sign-in.
- **Advanced**: access is restricted to the UID in `config/owner`, created only from the Console: the app cannot
  appoint the owner, not even for a project connected from the app.
- The rules in `firestore.rules` are the real protection of the data (the `apiKey` is public). Publish them before use
  and do not use test mode.
- `.env.local`, `.env.production.local`, `.firebaserc` and `emulator-data/` are ignored by Git: do not commit or publish
  them. Never put service keys in the frontend.
- **Backup**: from the account menu → «Storage and backup» you download the JSON backup (the CSV is for viewing expenses
  and, when imported, for adding new one-off expenses; it does not restore anything else); do it regularly and keep it
  outside the site. Firestore is not a backup.
- On-disk cache (`EXPO_PUBLIC_FIRESTORE_CACHE=persistent`): it holds personal data while you stay signed in; «Sign out»
  (in Storage and backup) clears it and reloads the page on the mode choice (if another Nummo tab is open the clearing
  fails and the cache stays until a later sign-out with a single tab). Always sign out on a shared device.
- The Firebase project's costs, quotas, billing and compliance are your responsibility. The software comes with no
  warranty.
- To report a vulnerability, see [SECURITY.md](SECURITY.md).

## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| `PERMISSION_DENIED` / access denied after sign-in | `config/owner` is missing, or the rules are not published in the right project. Check steps 4 and 5 |
| Access denied with the right account | The `uid` in `config/owner` does not match: copy it from Authentication → Users (not the email or Google ID); the field must be a string |
| `auth/unauthorized-domain` | The domain is not authorised: Authentication → Settings → Authorised domains |
| Sign-in popup blocked | Allow popups for the site and try again from a tap/click |
| The app reports a configuration error, or `build:cloud` stops | The four `EXPO_PUBLIC_FIREBASE_*` are missing, file and shell values conflict, or a `.env*` file contains `EXPO_PUBLIC_NUMMO_BACKEND`/`*_EMULATOR` |
| Changes to `.env.local` have no effect | Restart Expo, if needed with `npx expo start --web --clear` (variables are embedded in the bundle); rebuild for production |
| Emulator port in use (9099, 8180, 4000) | Use dedicated ports without stopping existing services; see [Firebase personale](docs/firebase-personale.md#porte-occupate-nei-test) |
| `build:cloud`: «EXPO_PUBLIC_GOOGLE_CLIENT_ID non è ammessa in una build cloud» | Google Drive backup was removed: remove the variable from `.env.production.local` or the shell |
| «Data unavailable on this device» | IndexedDB is blocked (private browsing, site data disabled): change the setting or browser |
| The Firebase CLI cannot find the project | The repository has no default project: always add `--project PROJECT_ID` |

## Repository layout

| Path | Contents |
| --- | --- |
| `App.tsx`, `src/` | Web app: `domain/` pure rules, `services/` storage and integrations, `features/` pages, `components/` and `theme/` shared controls, `i18n/` English strings |
| `tests/` | Node tests (`npm test`), emulator tests (`tests/emulator/`) and the hybrid runner |
| `firestore.rules`, `firebase.json`, `emulator-seed/` | Rules, Hosting and emulators (`public/firestore.rules` is the served copy) |
| `android/` | Android app (WebView of the published site) |
| `push-service/` | Optional Web Push notification service (Cloudflare Workers or local Node) |
| `scripts/` | Build, environment checks, measurements and test-data generators |
| `docs/` | Topic guides (Italian); `docs/testing/` fictitious test backups; `docs/design/` logo studies |
| `AGENTS.md`, `CLAUDE.md`, `HANDOFF.md` | Instructions and operational status for development assistants |
| `recap.md`, `IMPLEMENTATION_PLAN.md`, `TODO.md`, `docs/handoff-archive.md`, `docs/progress.md` | Historical archive: decisions and tests of past phases, not needed to use or modify the app |

## Licence

Nummo is distributed under the [GNU Affero General Public License v3.0](LICENSE) (`AGPL-3.0-only`). Anyone who
publishes a modified version, even only as a website, must offer its users the source code of that version (in the
app, About → «Source code» links to this repository). The Google Sans typeface in `public/fonts/` belongs to Google and
is licensed under the [SIL Open Font License 1.1](public/fonts/OFL.txt).

## Documentation

See the [index of guides, shared instructions and archives](docs/README.md) (in Italian).
