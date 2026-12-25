# HANDOFF — Nummo

## Stato al 25 dicembre 2026

- **Produzione** (`nummo-6b6e2`): Hosting `2f43e13` pubblicato il 25 dicembre e verificato. Rules `29718d3` pubblicate il 24 dicembre (liste registrate non modificabili), da provare con il proprietario.
- **Android**: Latest `android-v1.0.17` (versionCode 56) del 25 dicembre, asset `Nummo-1.0.17.apk`, icona "Pixel art" (ID `original`). SHA-256 `8fe5a1df…24ad` verificato. Aggiornamento provato sul telefono.
- **Worker push** `nummo-push`: versione `c0ce2fef` (`da4e462`) del 24 dicembre, con [prova di possesso e avviso di budget](docs/notifiche-push.md#come-funziona), di cui resta la consegna reale.
- Sito senza progetto Firebase (`6013129`): la configurazione va incollata su ogni dispositivo.
- **Pubblicati**: [cambio pagina](reports/qa/prestazioni-2026-12-25.md) e Filtri più rapidi, resta il giudizio del proprietario. "Scartare le modifiche?" nei template, provato sul telefono. Templates a griglia, nuovo template in uno schermo e suggerimenti nascondibili, resta il telefono.
- `AddCard`, Esercenti, arresto dello sfondo: resta il telefono.
- `SnowPile` anche con Filtri e su desktop, `TipNote`: resta il telefono. Neve a grumi: da pubblicare.
- Pubblicate le correzioni dell'[audit desktop](reports/qa/audit-desktop-linux-2026-12-25.md), senza rilievi aperti. Resta il telefono.
- Verifiche: typecheck, 751 test, build demo, emulatore 41. Hybrid: `034d716`.

## Funzioni da ricollaudare

- Novità 1.0.14-15: menu a tutta larghezza, scelte e fotocamera animate, provati in Chromium. Resta il telefono, anche per splash da 900 ms e icona "Pixel art" ingrandita nel launcher.
- Preferenze: Chromium IT/EN a 390 e 1280 px, con e senza categorie e fondi. Fondo comune provato in emulatore con le Rules `127d1d1`. Resta la prova con il proprietario.
- Desktop: Nuova spesa a tutta larghezza, calendario compatto, navigazione da 244 dp e grafici di Analisi più grandi. Resta Windows 11.
- Lista scansioni con ricerca, barra rapida mobile e filtri desktop, provata in Chromium IT/EN a 390 e 1280 px con touch simulato e AI fittizia. Nuovo primo passo di "Scansiona acquisto" pubblicato in `2e521f0`. Restano telefono e provider reale.
- Liste rapida e dettagliata, backup v13, categoria obbligatoria e prezzo in riga, provate in Chromium IT/EN a 320 e 1280 px. Resta il telefono.
- Termini e Informativa IT/EN provati a 320 e 1280 px. Resta l’accesso OAuth del proprietario.
- Easter egg (3 secondi su Nummo in Info), Campo minato e suggerimenti di Descrizione: resta il telefono.

## Attività aperte

- "Modifica esercente": sale con la tastiera. Resta il telefono.
- Barra di scorrimento e suoi scatti (1.0.9-1.0.15): nessuna prova su Android. Vibrazione provata nell’audit.
- Pixel 8: a vista splash e fogli, accesso Google, tre pulsanti ([App Android e tastiera](docs/android-tastiera.md)).
- `f7ff96d`: riga in fondo, camera, dialoghi.
- [Audit Android](reports/qa/audit-android-2026-12-24.md): chiuso.
- [Audit tecnico](docs/audit-tecnico.md): nessun rilievo aperto (R3 e S6 accettati). R5: da provare con due dispositivi. R6: resta Avanzata.
- Valutare un contatto email nell'informativa.
- [Misure su archivi grandi](docs/avvio-prestazioni.md#volumi-di-dati) e [storico operativo](docs/handoff-archive.md).

## Sul telefono (IT/EN)

- Backup JSON e CSV dal selettore file. Barra rapida: trascinamento.
- Abbonamenti: `paused` letto come annullato (le Rules lo ammettono ancora), "Riattiva" con scelta del giorno, "Annullati (n)" nascondibile, "Prodotti acquistati" con Indietro, nessuno sfondo animato dietro i pannelli.
- Fondi: frecce dei mesi nella scheda, "Aggiungi" e "Trasferisci" su una riga, azioni fisse nei dettagli, foto, impostazioni.
- Indietro (`window.nummoBack`): chiude lo strato in cima, poi cronologia della WebView, poi secondo piano. Provare pagine, overlay, Impostazioni e pagina iniziale.
- Tastiera con "Crea" fermo negli editor, editor prodotto, Filtri Uscite e note release. Da misurare: batteria. [Backup di collaudo](docs/testing/README.md) (`volume` fuori da Git).

[Indice](docs/README.md)
