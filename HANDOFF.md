# HANDOFF — Nummo

## Stato al 23 dicembre 2026

- **Produzione** (`nummo-6b6e2`): Hosting `e4f3104` pubblicato il 23 dicembre e verificato (19 file serviti identici a `dist/`). Rules `127d1d1` pubblicate il 19 dicembre: annullamento degli abbonamenti v1 entro le 1000 espressioni e `listFund` ammesso, provato dal proprietario sul telefono.
- **Android**: Latest `android-v1.0.0` (versionCode 39) del 20 dicembre, tag su `ffc6a86`: transizioni della tastiera, asset `Nummo-1.0.0.apk`. Certificato `00b1c85c…0fcf` e SHA-256 `1cc39165…73d3` verificati dopo download; `readRelease` riconosce la release dall’API pubblica.
- **Worker push** `nummo-push`: versione `d856a782` del 29 novembre con `RATE_LIMITER` (20 scritture/min per IP).
- **Pubblicato in `bf6bb08`:** ciambella desktop alta quanto la legenda, «Filtri» animati, cestino nella riga del prodotto. Provati in Chromium IT/EN, 320–1600 px.
- **Pubblicato in `efc6aaf`:** «Nessuna lista attiva.» in scheda, data della frequenza animata, ciambella desktop all’85% (testo in fondo da `e4f3104`). La splash Android animata che segue il tema è nel codice, provata su emulatore Android 17: **manca il nuovo APK**.
- **Verifiche correnti:** `npm run check` con 685 test; `test:hybrid` 11/11 ed emulatore 36/36 prima delle modifiche UI.

## Funzioni da ricollaudare

- Preferenze: Chromium IT/EN a 390 e 1280 px, con e senza categorie e fondi. Fondo comune provato in emulatore con le Rules `127d1d1`. Resta la prova con il proprietario.
- Desktop: Nuova spesa a tutta larghezza, calendario compatto, navigazione da 244 dp e grafici di Analisi più grandi, provati in Chromium IT/EN. Restano Windows 11 e il dettaglio transazioni di `bf39ccb`.
- Lista scansioni con ricerca, barra rapida mobile e filtri desktop, provata in Chromium IT/EN a 390 e 1280 px con touch simulato e AI fittizia. Restano telefono e provider reale.
- Liste rapida e dettagliata, backup v13, categoria obbligatoria e prezzo in riga, provate in Chromium IT/EN a 320 e 1280 px. Resta il telefono.
- Termini e Informativa IT/EN provati a 320 e 1280 px. Resta l’accesso OAuth del proprietario.

## Attività aperte

- [Piano tastiera Android](docs/android-tastiera.md): Fasi 1 e 2 pubblicate (Hosting `2307dc6`, APK 1.0.0), misure Pixel 8 nella guida.
- [Cambio pagina](docs/avvio-prestazioni.md#cambio-pagina) pubblicato (`ab3091a`): barre e menu opachi, sfondo in pausa all'ingresso. Pixel 8: frame oltre budget da 34 a 10 %. Pagine nascoste e icone `<img>` pubblicate (`9a12641`), misurate sul Pixel 8 il 23 dicembre. Indicatore CSS scartato.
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
