# Nummo

A personal expense tracker for the web: record expenses, organise them by category, manage subscriptions and see
where your money goes. Built with Expo / React Native Web, React Native Paper and strict TypeScript; an Android app
wraps the published site. The interface is in Italian and English; the technical guides in [`docs/`](docs/README.md)
are in Italian.

## Two modes

On first launch Nummo asks where to keep your data. You can change it later from **menu → Storage and backup →
Change mode**.

| | **Standard** (recommended) | **Advanced** (your own Firebase) |
| --- | --- | --- |
| Account | **None** | The Google account of the project owner |
| Where data lives | In the browser (IndexedDB) | In Cloud Firestore, in your own project |
| Offline | Everything works once the app is open | Cached reads; new expenses are marked «Waiting to be sent»; edits and backups need the network |
| Several devices | No: each device has its own archive | Yes, synced by Firestore |
| Backup | Manual JSON file, with an optional reminder | Manual JSON file (Firestore is not a backup) |
| Setup | None | Firebase project, rules and owner ([below](#installation)) |

The two archives are **separate**: changing mode copies, moves and deletes nothing. To bring data across, in Advanced
use **Storage and backup → From device to Firebase** or **From Firebase to device**: only what is missing is added,
after a summary, and categories with the same name are merged. There is no central server or shared database in
either mode.

### Standard: what to know

- **Data exists only in that browser on that device.** It is lost if you clear site data, uninstall the installed
  app, reset the device or use private browsing; some browsers (Safari) also delete data of sites unused for weeks.
  Another browser or profile is a different archive.
- Nummo asks the browser to keep the archive persistent; **Storage and backup** shows the result. It is not a
  guarantee.
- **Back up**: **Storage and backup → Download backup (JSON)**, and keep the file outside the browser. To recover,
  choose Standard on the new device and **Import backup (JSON)**. Without a backup, lost data cannot be recovered.
- **Delete all expenses** removes expenses and subscriptions after offering a backup; categories, funds, lists,
  templates and merchants stay.

## Features

- **New expense** with amount, date, description, category and optional **merchant** (suggestions from past
  merchants; a **Merchants** page to rename, merge or delete them).
- **Outgoings** with **Expenses** and **Subscriptions** views, search, filters and a month bar.
- **Subscriptions** (weekly, monthly, yearly) with free trials, price changes, cancellation and reactivation, and future
  frequency changes.
- **Categories** with 39 icons in three styles; **Analysis** with totals and donut, bar and block charts.
- Optional **funds and budgets**: groups of expenses with a monthly top-up and budget.
- **Shopping lists**: tick products and record one expense. Quick lists use a manual total. Detailed lists add up item prices.
- Optional **purchase scanning**: **Scan purchase** accepts photos and screenshots of receipts or purchase
  confirmations. After consent, the selected AI provider (Claude, OpenAI or Gemini) proposes the fields. Your API key
  stays in memory unless you choose to remember it in this browser. Saving the expense keeps the extracted data.
  **Scan list** can search by merchant, expense description or product.
- Optional **templates** of ready-made expenses.
- **Notifications** (system notifications only, even with the app closed): spending summary, subscription renewal
  notice and, in Standard, a backup reminder. On the web they need a small push service (see below); in the Android app
  the app schedules them itself.
- **App lock** with fingerprint, face or device PIN. It hides the data on screen but does not encrypt it. In Standard a
  6-digit Nummo PIN (stored only as a salted PBKDF2-SHA-256 hash) turns it off if you cannot unlock; in Advanced, sign
  out and back in.
- **Storage and backup**: JSON backup (v13, the only restore format, reads older versions) and CSV for viewing or
  importing one-off expenses.
- Light/dark theme, colours, Italian/English, layouts for phone, tablet and desktop; Android Back closes the top layer
  first.
- **Terms of use** and **Privacy policy** from the first screen and from **About**.

### Notifications setup

Web Push needs a delivery service (Cloudflare Workers, free plan, in [`push-service/`](push-service/)) and the variables
`EXPO_PUBLIC_NUMMO_PUSH_URL` and `EXPO_PUBLIC_NUMMO_PUSH_KEY`. The service receives only reminder times, never amounts
or descriptions, and limits writes per IP address. Setup, privacy and compatibility (iPhone only with Nummo on the
Home screen): [docs/notifiche-push.md](docs/notifiche-push.md). Without it, the Notifications page says that system
notifications are not configured.

### Link to fill in New expense

`https://<your site>/#nuova?importo=4,20&descrizione=Breakfast&esercente=Bar%20Sport&categoria=Groceries` opens New
expense with those fields filled in, for example from a phone automation after a payment (iPhone Shortcuts, Tasker or
MacroDroid). It only proposes: nothing is saved until you press «Save», unusable values are left out with a notice, and
the values never leave the device. It opens in the browser, not in the Android app.

| Parameter | Example | Notes |
| --- | --- | --- |
| `importo` (amount) | `12,50`, `12.50`, `€ 1.234,56` | Currency symbols and spaces ignored |
| `descrizione` (description) | `Bar` | Up to 100 characters |
| `esercente` (merchant) | `Bar Sport` | Up to 30 characters |
| `data` (date) | `2026-11-24`, `24/11/2026` | Empty = today |
| `categoria` (category) | `Groceries` | An existing category, case-insensitive; never created |
| `fondo` (fund) | `Home`, `Nessuno` | An active fund, or `Nessuno` (none) |

## Requirements

| What | Details |
| --- | --- |
| Node.js | `^22.18`, `^24.3` or `^26` (preferably an LTS) and npm |
| Java | Only for the local emulators (tested with Java 21) |
| Firebase project | Only for Advanced: Authentication, Cloud Firestore and, to publish, Hosting. No Cloud Functions, service accounts or Blaze plan |

Hosting and Firestore have free [quotas](https://firebase.google.com/docs/firestore/quotas): check them rather than
assuming they are unlimited.

## Installation

Every step is required unless marked optional. To use Advanced without installing anything, you can instead connect
your Firebase project from the app («Use your own Firebase project» on the sign-in screen), which walks you through the
Console; see [docs/firebase-personale.md](docs/firebase-personale.md).

### 1. Local trial without Firebase (optional)

```sh
git clone <repository-URL> nummo && cd nummo
npm ci
npm run emulators        # terminal 1: local Auth and Firestore
npm run emulators:seed   # terminal 2, once they are running
npm run dev:demo         # demo with simulated accounts
```

The demo uses the fictitious project `demo-nummo`. Choose **Advanced** for the simulated accounts or **Standard** for
the on-device archive (no emulators needed).

### 2. Create the Firebase project

In the [Firebase Console](https://console.firebase.google.com):

1. Create a project and register a **Web** app (Project settings → Your apps).
2. **Authentication** → Sign-in method → enable **Google**.
3. **Firestore Database** → create the `(default)` database, Standard edition, in **production** mode (not test).
4. Copy the four `firebaseConfig` values `apiKey`, `authDomain`, `projectId`, `appId`. They are public, not secrets.

### 3. Configure the variables

```sh
cp .env.example .env.local                                      # development (npm run dev)
echo "NUMMO_HOSTING_PROJECT=PROJECT_ID" > .env.production.local  # where deploy:hosting publishes
```

Fill in the four `EXPO_PUBLIC_FIREBASE_*` variables in `.env.local` only: the published site contains no Firebase project, and
each user connects their own from the app. Do not add `EXPO_PUBLIC_NUMMO_BACKEND` or `*_EMULATOR`
variables: the npm scripts choose the environment and stop if they find them. `.env*` files are ignored by Git.

### 4. Publish the Firestore rules

```sh
npx firebase login
npx firebase deploy --only firestore:rules --project PROJECT_ID
```

The repository has no default project: always pass `--project`.

### 5. First sign-in and owner

1. Run the production build locally: `npm run build:cloud && npm run preview:cloud`.
2. Choose **Advanced**, paste the `firebaseConfig` of step 2 and press **Connect**, then sign in with Google. Data access is denied: expected, the owner is not set yet.
3. Console → Authentication → Users: copy your **UID** (not your email).
4. Console → Firestore → collection `config`, document `owner`, one string field `uid` set to that UID.
5. Reload: you can now add an expense. Check that a second Google account is refused.

## Publishing

Requires Hosting enabled in the project and `npx firebase login`.

```sh
npm run deploy:hosting -- --dry-run            # build and checks only; shows the target project
npm run deploy:hosting -- --channel preview    # temporary URL (7 days)
npm run deploy:hosting                         # live site: https://PROJECT_ID.web.app
```

The script reads the project from `NUMMO_HOSTING_PROJECT` (or, in older files, `EXPO_PUBLIC_FIREBASE_PROJECT_ID`), rebuilds with `build:cloud` and publishes
**Hosting only**: after an update that changes `firestore.rules`, publish the rules again by hand (step 4). Never run
`firebase deploy` without `--only`. Add preview URLs and custom domains to Authentication → Settings → Authorised
domains.

**As a PWA**: Nummo can be added to the Home screen. The service worker only handles notifications and an offline page;
it does not cache the app, so a cold start without network is not guaranteed. Installation has not yet been tested on
real devices.

## Development

| Command | Environment | What it does |
| --- | --- | --- |
| `npm run dev:demo` | emulator | Fully local, simulated accounts (needs `emulators` and `emulators:seed`) |
| `npm run dev` | hybrid | Local Firestore plus real Google sign-in from `.env.local` |
| `npm run build:cloud` / `preview:cloud` | cloud | Production build in `dist/` / local preview against the project you connect |
| `npm run check` | – | Typecheck, tests and demo build (`dist-demo/`, never to be published) |
| `npm run test:emulator` | emulator | SDK and Security Rules tests |
| `npm run test:hybrid` | emulator | Tests of the hybrid runner |

`npm run dev` reuses a running Firestore emulator only if it belongs to the expected project, keeps data in
`emulator-data/` and stops only what it started. The local project needs an owner once:
`npm run emulators:seed:owner -- PROJECT_ID UID`. Details in [docs/firebase-personale.md](docs/firebase-personale.md);
architecture and conventions in [AGENTS.md](AGENTS.md) and [docs/architecture.md](docs/architecture.md).

To update your site: `git pull`, `npm ci`, `npm run check`, `npm run deploy:hosting`.

## Android app

`android/` is an Android app that shows the published site in a WebView, adding native vibration, coloured system
bars, native Google sign-in and locally scheduled notifications. A compatible APK can connect to a personal Firebase project after the owner authorizes its public OAuth client in Authentication → Sign-in method → Google → Safelist client IDs from external projects. Interface changes arrive
with each Hosting deploy, without reinstalling. Standard data in the app is separate from the browser's: move it with a
backup.

Publish the web bundle with support for the origin-checked bridge before distributing a new APK that uses it. The web
bundle also supports older installed APKs.

Requirements: Android SDK (platform 37, build-tools) and JDK 17+. In `android/local.properties` (ignored by Git):

```properties
sdk.dir=/path/to/Android/Sdk
nummo.url=https://PROJECT_ID.web.app/
nummo.firebaseProject=PROJECT_ID
nummo.googleClientId=…apps.googleusercontent.com   # OAuth web client (client_type 3 of `firebase apps:sdkconfig ANDROID APP_ID`)
```

For Google sign-in, register an Android app `app.nummo.android` in Firebase with the SHA-1 and SHA-256 of your signing
key. The key goes in `android/keystore.properties` (`storeFile`, `storePassword`, `keyAlias`, `keyPassword`, ignored by
Git). **Keep a copy of it**: without the same key the app cannot be updated.

```bash
cd android
./gradlew assembleRelease   # signed APK in app/build/outputs/apk/release/
./gradlew assembleDebug     # against a local build: serve dist-demo on 127.0.0.1:8095, adb reverse tcp:8095 tcp:8095
```

**In-app updates.** The app checks GitHub Releases (public API, no token) and offers «Update available» with the
release notes; updating is optional. It downloads the APK, verifies SHA-256, package, higher version and **same signing
key**, then hands it to Android's installer. To publish a release the app will see:

1. raise `versionCode` and `versionName` (numeric, e.g. `1.0.1`) in `android/app/build.gradle.kts`, and `version` in `package.json` and `app.json`;
2. build with the same key and rename the APK `Nummo-<version>.apk` (releases before 1.0.0 used `nummo-<version>.apk`; the app reads both);
3. `sha256sum Nummo-<version>.apk > Nummo-<version>.apk.sha256`;
4. `gh release create android-v<version> Nummo-<version>.apk Nummo-<version>.apk.sha256 --verify-tag --title "Nummo Android <version>" --notes-file notes.md`
   (published, marked Latest, tag already pushed). The release body is shown as «What's new».

## Security

- **Standard**: the archive is stored in the browser, and anyone using that browser can see it. Optional purchase scanning sends the selected image, category names and API key to your chosen AI provider. Optional web notifications send delivery and reminder settings to the push service.
- **Advanced**: only the UID in `config/owner` can read or write, and the app cannot appoint the owner. The rules in
  `firestore.rules` are the real protection (the `apiKey` is public): publish them before use, never use test mode.
- With `EXPO_PUBLIC_FIRESTORE_CACHE=persistent` the on-disk cache holds personal data until you **Sign out**; always
  sign out on shared devices.
- Never commit `.env.local`, `.env.production.local`, `.firebaserc` or `emulator-data/`, and never put service keys in
  the frontend. Costs, quotas and compliance of your Firebase project are your responsibility.
- To report a vulnerability, see [SECURITY.md](SECURITY.md).

## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| `PERMISSION_DENIED` after sign-in | `config/owner` is missing or the rules are in another project: check steps 4 and 5 |
| Denied with the right account | The `uid` in `config/owner` must be the UID from Authentication → Users, as a string |
| `auth/unauthorized-domain` | Add the domain in Authentication → Settings → Authorised domains |
| Sign-in popup blocked | Allow popups for the site and try again |
| Configuration error, or `build:cloud` stops | Missing `EXPO_PUBLIC_FIREBASE_*` in `.env.local` (`npm run dev`), conflicting file and shell values, or `EXPO_PUBLIC_NUMMO_BACKEND`/`*_EMULATOR` in a `.env*` file |
| `.env.local` changes ignored | Restart Expo (`npx expo start --web --clear`); rebuild for production |
| Emulator port in use (9099, 8180, 4000) | Use dedicated ports: [docs/firebase-personale.md](docs/firebase-personale.md#porte-occupate-nei-test) |
| «EXPO_PUBLIC_GOOGLE_CLIENT_ID non è ammessa in una build cloud» | Google Drive backup was removed: drop the variable |
| «Data unavailable on this device» | IndexedDB is blocked (private browsing, site data off): change setting or browser |
| The Firebase CLI cannot find the project | Always pass `--project PROJECT_ID` |

## Repository layout

| Path | Contents |
| --- | --- |
| `App.tsx`, `src/` | Web app: `domain/` pure rules, `services/` storage and integrations, `features/` pages, `components/` and `theme/` shared UI, `i18n/` English strings |
| `tests/` | Node tests, emulator tests and hybrid runner tests |
| `firestore.rules`, `firebase.json`, `emulator-seed/` | Rules, Hosting and emulators (`public/firestore.rules` is the served copy) |
| `android/`, `push-service/` | Android app; optional Web Push service |
| `scripts/` | Build, environment checks, measurements and test-data generators |
| `docs/` | Topic guides (Italian), fictitious test backups, logo studies |
| `AGENTS.md`, `CLAUDE.md`, `HANDOFF.md` | Instructions and status for development assistants |
| `recap.md` | Original v0.4 specification. Read before functional changes. Later decisions take precedence. |
| `TODO.md` | Agreed ideas not implemented yet (Italian) |
| `IMPLEMENTATION_PLAN.md`, `docs/handoff-archive.md`, `docs/progress.md` | Historical archive, not needed to use or modify the app |

Status: personal project; Hosting releases are recorded in [HANDOFF.md](HANDOFF.md). Automated and emulated-browser
checks are distinct from tests on real devices, which are not complete yet.

## Licence

[GNU AGPL v3.0](LICENSE) (`AGPL-3.0-only`): anyone who publishes a modified version, even only as a website, must
offer its users the source code (in the app, About → «Source code» links here). The Google Sans typeface in
`public/fonts/` is © Google under the [SIL Open Font License 1.1](public/fonts/OFL.txt).
