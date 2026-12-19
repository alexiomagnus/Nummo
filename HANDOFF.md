# HANDOFF — Nummo

## Stato al 20 dicembre 2026

- **Produzione** (`nummo-6b6e2`): Hosting `4136951` pubblicato il 20 dicembre e verificato (HTML, offline, SW, bundle e `firestore.rules` pubblico identici a `dist/`). Rules `127d1d1` pubblicate il 19 dicembre (compilazione OK, «Deploy complete!»): annullamento degli abbonamenti v1 con categoria, fondo ed esercente entro le 1000 espressioni, e `listFund` ammesso. Annullamento di ChatGPT Plus provato dal proprietario sul telefono.
- **Android**: Latest `android-v0.3.35` (versionCode 38) del 20 dicembre, tag su `4b6d067`: target e compile SDK 37 (Android 17), Gradle 9.9.4, Lint release senza avvisi. Certificato `00b1c85c…0fcf` e SHA-256 APK `1e91e0be…de7c` verificati dopo download, Latest nell’API delle release.
- **Worker push** `nummo-push`: versione `d856a782` del 29 novembre con `RATE_LIMITER` (20 scritture/min per IP).
- **Pubblicato in `7cc97f9`:** azioni dei moduli ferme sotto la tastiera, Analisi desktop (legenda 320–480 dp, barra del periodo), entrata dei tre grafici, calendario desktop, scansione con trascina/incolla, preferiti senza scelte, promemoria backup in pagina solo di riserva. Provati in Chromium IT/EN (`check-keyboard`, 390–1920 px).
- **Verifiche correnti:** typecheck e 673 test Node (ripetuti il 20 dicembre), emulatore Firestore 36/36. Release 0.3.35: build firmata e Lint release (vedi Android); prova su dispositivo aperta. [Collaudo](docs/avvio-prestazioni.md).

## Funzioni da ricollaudare

- Preferenze: Chromium IT/EN a 390 e 1280 px, con e senza categorie e fondi. Fondo comune provato in emulatore con le Rules `127d1d1`. Resta la prova con il proprietario.
- Desktop: Nuova spesa a tutta larghezza, calendario compatto, navigazione da 244 dp e grafici di Analisi più grandi, provati in Chromium IT/EN. Restano Windows 11 e il dettaglio transazioni di `bf39ccb`.
- Lista scansioni con ricerca, barra rapida mobile e filtri desktop, provata in Chromium IT/EN a 390 e 1280 px con touch simulato e AI fittizia. Restano telefono e provider reale.
- Liste rapida e dettagliata, backup v13, categoria obbligatoria e prezzo in riga, provate in Chromium IT/EN a 320 e 1280 px. Resta il telefono.
- Termini e Informativa IT/EN provati a 320 e 1280 px. Resta l’accesso OAuth del proprietario.

## Attività aperte

- [Piano tastiera Android](docs/android-tastiera.md): Fase 1 pubblicata (`4136951`). Fase 2 locale: APK `1.0.0` firmato (`Nummo-1.0.0.apk`, SHA-256 `1cc39165…73d3`), non pubblicato. Misurata su Pixel 8: jank da 1,6–2,6 a 0,7–1,0 %, layout −92 %. Prima della release: Hosting col bundle che accetta `Nummo-*.apk`.
- Pixel 8 con la 0.3.35 (target 37, in uso; tastiera misurata): aggiornamento dall’app, accesso Google con progetto personale, tre pulsanti, Indietro.
- Su GitHub attivare «Private vulnerability reporting». Valutare un contatto email nell'informativa. Il creatore sostituirà la foto del profilo.
- [Misure su archivi grandi](docs/avvio-prestazioni.md#volumi-di-dati) e [storico operativo](docs/handoff-archive.md).

## Da vedere sul telefono (IT/EN)

- Backup JSON dal selettore file Android e rilettura. Trascinamento della barra rapida e distanza dalla navigazione Android (simulati in Chromium).
- Abbonamenti: nota «Abbonamenti esclusi», `paused` letto come annullato (le Rules lo ammettono ancora), «Riattiva» con scelta del giorno, «Annullati (n)» nascondibile, «Prodotti acquistati» con Indietro, nessuno sfondo animato dietro i pannelli.
- Fondi: frecce dei mesi nella scheda, «Aggiungi» e «Trasferisci» su una riga, azioni fisse nei dettagli, foto, impostazioni.
- Indietro (`window.nummoBack`): chiude lo strato in cima, poi cronologia della WebView, poi secondo piano. Provare pagine, overlay, Impostazioni e pagina iniziale.
- Tastiera con «Crea» fermo in Nuova lista e negli altri editor, editor prodotto, Filtri Uscite e note release. Da misurare: memoria nativa, batteria. Fixture: [Backup di collaudo](docs/testing/README.md) (`volume` fuori da Git).

[Audit tecnico](docs/audit-tecnico.md) · [Indice](docs/README.md)
