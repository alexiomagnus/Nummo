# HANDOFF — Nummo

## Stato al 20 dicembre 2026

- **Produzione** (`nummo-6b6e2`): Hosting `f54a626` pubblicato il 20 dicembre e verificato (HTML, offline, SW, bundle e `firestore.rules` pubblico identici a `dist/`). Rules `127d1d1` pubblicate il 19 dicembre: annullamento degli abbonamenti v1 entro le 1000 espressioni e `listFund` ammesso, provato dal proprietario sul telefono.
- **Android**: Latest `android-v1.0.0` (versionCode 39) del 20 dicembre, tag su `ffc6a86`: transizioni della tastiera, asset `Nummo-1.0.0.apk`. Certificato `00b1c85c…0fcf` e SHA-256 `1cc39165…73d3` verificati dopo download; `readRelease` riconosce la release dall’API pubblica.
- **Worker push** `nummo-push`: versione `d856a782` del 29 novembre con `RATE_LIMITER` (20 scritture/min per IP).
- **Pubblicato in `7cc97f9`:** azioni dei moduli sotto la tastiera, Analisi desktop, entrata dei grafici, calendario desktop, scansione con trascina/incolla, preferiti senza scelte, promemoria backup solo di riserva. Provati in Chromium IT/EN (`check-keyboard`, 390–1920 px).
- **Verifiche correnti:** `npm run check` con 681 test (20 dicembre), emulatore Firestore 36/36. [Collaudo](docs/avvio-prestazioni.md).

## Funzioni da ricollaudare

- Preferenze: Chromium IT/EN a 390 e 1280 px, con e senza categorie e fondi. Fondo comune provato in emulatore con le Rules `127d1d1`. Resta la prova con il proprietario.
- Desktop: Nuova spesa a tutta larghezza, calendario compatto, navigazione da 244 dp e grafici di Analisi più grandi, provati in Chromium IT/EN. Restano Windows 11 e il dettaglio transazioni di `bf39ccb`.
- Lista scansioni con ricerca, barra rapida mobile e filtri desktop, provata in Chromium IT/EN a 390 e 1280 px con touch simulato e AI fittizia. Restano telefono e provider reale.
- Liste rapida e dettagliata, backup v13, categoria obbligatoria e prezzo in riga, provate in Chromium IT/EN a 320 e 1280 px. Resta il telefono.
- Termini e Informativa IT/EN provati a 320 e 1280 px. Resta l’accesso OAuth del proprietario.

## Attività aperte

- [Piano tastiera Android](docs/android-tastiera.md): Fasi 1 e 2 pubblicate (Hosting `2307dc6`, APK 1.0.0). Su Pixel 8 jank da 1,6–2,6 a 0,7–1,0 %, layout −92 %. Correzione `ffc6a86` (commento visibile sopra i fogli) pubblicata.
- [Cambio pagina](docs/avvio-prestazioni.md#cambio-pagina), locale e non pubblicato: barre e menu opachi anche nella WebView Android, sfondo in pausa all'ingresso di una pagina. Pixel 8: frame oltre budget da 28–33 a 13 %. Restano pagine in `Activity`, indicatore JS, `onLayout`.
- Pixel 8 con la 1.0.0 (installata via adb sopra la 0.3.35, dati intatti): prova a vista di tastiera e fogli, accesso Google, tre pulsanti, Indietro.
- Su GitHub attivare «Private vulnerability reporting». Valutare un contatto email nell'informativa. Il creatore sostituirà la foto del profilo.
- [Misure su archivi grandi](docs/avvio-prestazioni.md#volumi-di-dati) e [storico operativo](docs/handoff-archive.md).

## Da vedere sul telefono (IT/EN)

- Backup JSON dal selettore file Android e rilettura. Trascinamento della barra rapida e distanza dalla navigazione Android (simulati in Chromium).
- Abbonamenti: nota «Abbonamenti esclusi», `paused` letto come annullato (le Rules lo ammettono ancora), «Riattiva» con scelta del giorno, «Annullati (n)» nascondibile, «Prodotti acquistati» con Indietro, nessuno sfondo animato dietro i pannelli.
- Fondi: frecce dei mesi nella scheda, «Aggiungi» e «Trasferisci» su una riga, azioni fisse nei dettagli, foto, impostazioni.
- Indietro (`window.nummoBack`): chiude lo strato in cima, poi cronologia della WebView, poi secondo piano. Provare pagine, overlay, Impostazioni e pagina iniziale.
- Tastiera con «Crea» fermo in Nuova lista e negli altri editor, editor prodotto, Filtri Uscite e note release. Da misurare: memoria nativa, batteria. Fixture: [Backup di collaudo](docs/testing/README.md) (`volume` fuori da Git).

[Audit tecnico](docs/audit-tecnico.md) · [Indice](docs/README.md)
