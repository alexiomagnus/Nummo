# Nummo

A personal expense tracker for the web and Android, in Italian and English. Record expenses, manage subscriptions, funds
and shopping lists, and see where your money goes.

**[Open Nummo](https://nummo-6b6e2.web.app)** · **[Download the Android app](https://github.com/alexiomagnus/Nummo/releases/latest)**

## Two modes

| | **Standard** (recommended) | **Advanced** |
| --- | --- | --- |
| Account | None | Your Google account |
| Your data | On this device only | In your own Firebase project, synced across devices |
| Setup | None | About 10 minutes, guided by the app |

You can switch mode at any time. The two archives stay separate, and you can copy data from one to the other in Advanced.

> **Make backups.** In Standard, clearing the browser's site data or losing the device deletes your expenses. Use
> **Storage and backup → Download backup (JSON)** in either mode.

## Features

- Expenses with categories, merchants and templates
- Subscriptions with free trials, price changes and renewals
- Analysis with donut, bar and block charts
- Optional funds, monthly budgets and shopping lists
- Optional purchase scanning and text-based bulk entry with one personal API key (Google Gemini, OpenAI, Anthropic or Groq). Review drafts before saving. For PDFs on Groq, upload a screenshot.
- Optional notifications and app lock
- JSON backup, CSV import and export

## Run it locally

You need Node.js (`^22.18`, `^24.3` or `^26`) and, for the emulators, Java 25 or later. The emulator scripts use `~/.local/share/nummo/java-25/bin/java` if present, otherwise the Java on your PATH.

```sh
git clone https://github.com/alexiomagnus/Nummo.git && cd Nummo
npm ci
npm run emulators        # terminal 1
npm run emulators:seed   # terminal 2, once the emulators are running
npm run dev:demo         # then open the address it shows
```

Everything stays on your computer, with simulated accounts. Run `npm run check` before submitting a change.

## Publish your own copy

You need a Firebase project with Hosting enabled.

```sh
echo "NUMMO_HOSTING_PROJECT=PROJECT_ID" > .env.production.local
npx firebase login
npm run deploy:hosting -- --dry-run   # build and checks only
npm run deploy:hosting                # publishes the site
```

The site contains no Firebase project: each person connects their own from the app.

## Documentation

The guides are in Italian.

- [Firebase setup, development and publishing](docs/firebase-personale.md)
- [Building and releasing the Android app](docs/android-rilascio.md)
- [Notifications](docs/notifiche-push.md)
- [Architecture](docs/architecture.md) and [all the guides](docs/README.md)
- [Reporting a vulnerability](SECURITY.md)

## Licence

[GNU AGPL v3.0](LICENSE): if you publish a modified version, you must offer its source code to its users. The Google Sans
typeface is © Google, under the [SIL Open Font License 1.1](public/fonts/OFL.txt).
