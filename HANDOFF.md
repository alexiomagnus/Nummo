# HANDOFF — Nummo

## Stato al 30 novembre 2026

- **Hosting** (`nummo-6b6e2`): deploy `9f96cd9` verificato (HTML e JS identici alla build cloud, header CSP presente). Rules invariate: restano quelle di `2263471` (con `unchecked`, `paused` ancora ammesso).
- **Android**: release registrata `android-v0.3.29` (versionCode 32), certificato `00b1c85c…0fcf`, SHA-256 dell'APK `eea0e988…688a`, tag sul commit `0220a1f`. `package.json` e `app.json` (0.1.0) sono versioni del bundle web, indipendenti.
- **Worker push** `nummo-push`: versione `d856a782` del 29 novembre con `RATE_LIMITER` (20 scritture/min per IP; 429 verificato con una raffica).
- **Verifiche locali**: `npm run check` riuscito (659 test). Firestore: 31 sottoprove, recupero dopo il primo commit di cancellazione. Avviso cache e scelta chiave AI verificati in Chromium IT/EN.

In Hosting: avviso cache al logout, chiavi AI in memoria per default, consenso AI, preflight CSV e copia di recupero Firestore. Ciambella/Blocchi: 10 voci. Salto in Barre.

## Pubblicato il 30 novembre

- Salto nascosto da 1024 px. Spese, Abbonamenti, rinnovi e dettaglio lista: salto dopo la decima riga. Analisi: salto con «Altre» aperto in Ciambella o Blocchi. Liste: controllo dei duplicati in aggiunta e modifica. Invio sul totale registra la spesa. Chromium a 390 px IT/EN: soglia in Spese, Abbonamenti e Liste, duplicati in aggiunta e modifica. Scheda Blocchi stabile a 320, 390 e 1280 px.

## Pubblicato il 29 novembre (`89498c7`, `e3a9007`, `36dccb7`: README e guida semplificati)

- Licenza AGPL-3.0-only, `public/fonts/OFL.txt` (Google Sans è OFL), `SECURITY.md`, README solo in inglese. CSP con `base-uri`, `object-src`, `frame-ancestors`, `form-action`.
- Termini di utilizzo e Informativa sulla privacy (IT/EN) da pagina iniziale (`#termini`, `#privacy`) e da Info; riga «Codice sorgente». Foto del profilo ripristinata su richiesta (è un fotogramma di un film: l'utente la sostituirà). Verificati in Chromium a 320 e 1280 px (IT/EN); accesso Google sul sito non riprovato.
- Da fare su GitHub (utente): attivare «Private vulnerability reporting». Valutare un contatto email nell'informativa.

## Pubblicato in precedenza (fino a `0220a1f`)

- Ricerca nascosta senza voci, riepilogo Abbonamenti solo con rinnovi, dettaglio fondo compatto, «Mostra altre spese» a tutta larghezza, focus in Nuova lista e Modifica esercente, grafici stabili al resize.
- «Template» anche con elenco vuoto. Il bundle pubblicato include il salto fluttuante nelle liste lunghe, disattivabile da Impostazioni → Funzionalità.
- Prestazioni: `WindowedList` (Altre categorie da 19,4 s a 0,27 s), import fino a 64 MB; Uscite 1,7–2,8 s con 1.400 spese nel mese. [Volumi](docs/avvio-prestazioni.md#volumi-di-dati).

## Da vedere sul telefono (APK 0.3.29, IT/EN)

- **Pubblicato il 29 novembre (`4d38929`, `1400409`)**: nota «Abbonamenti esclusi» in Uscite; abbonamenti senza pausa (`paused` letto come annullato), «Riattiva» con scelta del giorno e «Da questo giorno»/«Come prima», sezione «Annullati (n)» nascondibile da Impostazioni → Funzionalità; «Prodotti acquistati» come schermo con Indietro; nessuno sfondo animato dietro schermi e pannelli. Rules ammettono ancora `paused` (pulizia opzionale).
- Fondi senza barra del mese, frecce dei mesi nella scheda del fondo; «Aggiungi» e «Trasferisci» su una riga; azioni fisse nei dettagli dei fondi, preparazione della foto, impostazioni.
- Indietro su Android: chiude lo strato in cima (`window.nummoBack`). Se la pagina non gestisce l’azione, torna nella cronologia della WebView quando disponibile, altrimenti va in secondo piano. Provare tra pagine, overlay, Impostazioni e pagina iniziale.
- Avviso di aggiornamento, rientro in primo piano della WebView, tastiera in Nuova lista, Modifica esercente e Modifica spesa.
- Da misurare: fluidità a 90/120 Hz, memoria nativa, batteria. Fixture di collaudo: [Backup di collaudo](docs/testing/README.md) (`gui` in Git; `volume` resta fuori da Git per scelta).

[Audit tecnico](docs/audit-tecnico.md) · [Indice](docs/README.md)
