# HANDOFF — Nummo

## Stato al 29 novembre 2026

- **Hosting** (`nummo-6b6e2`): bundle del commit `0220a1f` (verificato byte per byte sul sito). Rules invariate: restano quelle di `2263471` (con `unchecked`, `paused` ancora ammesso).
- **Android**: ultima release `android-v0.3.29` (versionCode 32), certificato `00b1c85c…0fcf`, SHA-256 dell'APK `eea0e988…688a` (uguale a quello della release Latest), tag sul commit `0220a1f`. `package.json` e `app.json` (0.1.0) sono versioni del bundle web, indipendenti.
- **Verifiche locali**: `npm run check` riuscito (657 test). Rules: 25 sottoprove riuscite il 29 novembre. Prove IME e tastiera in [Avvio e prestazioni](docs/avvio-prestazioni.md#tastiera-e-ridisegni-dello-sfondo).

## Da pubblicare (audit del repository pubblico, 29 novembre)

- Licenza AGPL-3.0-only (`LICENSE`), `public/fonts/OFL.txt` per Google Sans, `SECURITY.md`, README con sintesi inglese e mappa. Info: riga «Codice sorgente» e iniziale al posto della foto (fotogramma di un film, rimosso). Verificato in Chromium a 320 e 1280 px (IT/EN).
- Hosting: CSP con `base-uri`, `object-src`, `frame-ancestors`, `form-action` (header non provato su Hosting). Push: limite facoltativo per IP (`RATE_LIMITER`), da aggiungere a `wrangler.toml` e ridistribuire.
- Da fare su GitHub: attivare «Private vulnerability reporting» (oggi spento). La vecchia foto resta nella cronologia Git.

## Pubblicato su Hosting (fino a `0220a1f`)

- Ricerca nascosta senza voci, riepilogo Abbonamenti solo con rinnovi, dettaglio fondo compatto, «Mostra altre spese» a tutta larghezza, focus in Nuova lista e Modifica esercente, grafici stabili al resize.
- Salto fluttuante (da `aed9881`, esteso con `1866f87`) in Uscite, liste, rinnovi, Lista scontrini, Esercenti e Analisi; disattivabile da Impostazioni → Funzionalità. «Template» anche con elenco vuoto. Prove Chromium a 320, 390 e 1280 px (IT/EN).
- Prestazioni: `WindowedList` (Altre categorie da 19,4 s a 0,27 s), import fino a 64 MB; Uscite 1,7–2,8 s con 1.400 spese nel mese. [Volumi](docs/avvio-prestazioni.md#volumi-di-dati).

## Da vedere sul telefono (APK 0.3.29, IT/EN)

- **Pubblicato il 29 novembre (`4d38929`, `1400409`)**: nota «Abbonamenti esclusi» in Uscite; abbonamenti senza pausa (`paused` letto come annullato), «Riattiva» con scelta del giorno e «Da questo giorno»/«Come prima», sezione «Annullati (n)» nascondibile da Impostazioni → Funzionalità; «Prodotti acquistati» come schermo con Indietro; nessuno sfondo animato dietro schermi e pannelli. Rules ammettono ancora `paused` (pulizia opzionale).
- Fondi senza barra del mese, frecce dei mesi nella scheda del fondo; «Aggiungi» e «Trasferisci» su una riga; azioni fisse nei dettagli dei fondi, preparazione della foto, impostazioni.
- Indietro su Android: chiude lo strato in cima (`window.nummoBack`). Se la pagina non gestisce l’azione, torna nella cronologia della WebView quando disponibile, altrimenti va in secondo piano. Provare tra pagine, overlay, Impostazioni e pagina iniziale.
- Avviso di aggiornamento, rientro in primo piano della WebView, tastiera in Nuova lista, Modifica esercente e Modifica spesa.
- Da misurare: fluidità a 90/120 Hz, memoria nativa, batteria. Fixture di collaudo: [Backup di collaudo](docs/testing/README.md) (`gui` in Git; `volume` resta fuori da Git per scelta).

[Indice delle guide e degli archivi](docs/README.md)
