# HANDOFF — Nummo

## Stato al 28 novembre 2026

- Riferimento applicativo del checkout `1b4f316`. Il registro di rilascio `4eb6788` attesta che il commit è su `origin/main` e pubblicato su Firebase Hosting (`nummo-6b6e2`), con verifica del bundle servito.
- Android **0.3.23**, versionCode **26**. Il registro attesta la release `android-v0.3.23` con APK, checksum SHA-256 e certificato coincidente con 0.3.22. La WebView carica il sito pubblicato.
- Ultimo `npm run check` documentato prima della pubblicazione: typecheck, 632 test e build demo riusciti. La suite emulatori non è stata rieseguita per quella release, che non cambiava accesso dati o Rules.
- Chromium ha verificato le tre schede di configurazione dell'abbonamento a 390×844 e 1280×900. Tastiera e transizioni sono state misurate in emulazione. Procedura e risultati in [Avvio e prestazioni](docs/avvio-prestazioni.md#tastiera-e-ridisegni-dello-sfondo).
- Durante il riordino documentale, `npm test` ha superato di nuovo 632 test. Le attestazioni di pubblicazione e le misure in emulazione provengono dal registro precedente.

## Verifiche aperte

- Su telefono, partire da una versione precedente e verificare l'avviso di aggiornamento, «Più tardi», Indietro e l'ordine rispetto al blocco dell'app.
- Controllare la tastiera della WebView in Nuova lista e Modifica spesa. Se c'è ritardo, misurare viewport e transizioni sul dispositivo. Restano da misurare anche fluidità a 90/120 Hz, memoria nativa e batteria.
- Verificare campi opachi anche in tema chiaro e AMOLED, pillola e FAB sopra la maniglia, inquadratura della fotocamera, pannelli a metà e interi, spunta immediata nelle liste e cambio tema a cerchio.

[Indice delle guide e degli archivi](docs/README.md)
