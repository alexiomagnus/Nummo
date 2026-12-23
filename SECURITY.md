# Sicurezza / Security

## Segnalare una vulnerabilità

Non aprire una issue pubblica. Usa **Security → Report a vulnerability** su GitHub (segnalazione privata) e indica:
versione o commit, modalità (Standard o Avanzata), passi per riprodurre e impatto. Risposta indicativa entro 14 giorni:
è un progetto personale mantenuto da una sola persona.

Non provare la segnalazione sul sito pubblicato o su progetti Firebase altrui: usa la demo locale
(`npm run emulators`, `npm run emulators:seed`, `npm run dev:demo`) descritta nel [README](README.md#run-it-locally).

## Ambito

- Le regole Firestore (`firestore.rules`): accesso ai dati di `users/{uid}` da chi non è il proprietario in `config/owner`.
- L'app web e Android: esposizione di dati locali (IndexedDB, cache dell'SDK, backup), import di archivi malevoli.
- Il servizio push (`push-service/`): registrazioni o invii non autorizzati.

Fuori ambito: la configurazione web di Firebase (`apiKey`, `projectId`), che è pubblica per natura, e i progetti
Firebase personali configurati da altri.

## Reporting a vulnerability

Please do not open a public issue. Use GitHub's **Security → Report a vulnerability** (private advisory) with the
version or commit, the mode (Standard or Advanced), steps to reproduce and the impact. Test only against the local
demo, never against the published site or someone else's Firebase project.
