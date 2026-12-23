# HANDOFF — Nummo

## Stato al 24 dicembre 2026

- **Produzione** (`nummo-6b6e2`): Hosting `93675e1` pubblicato il 24 dicembre e verificato (19 file serviti identici a `dist/`). Rules `127d1d1` pubblicate il 19 dicembre: annullamento degli abbonamenti v1 entro le 1000 espressioni e `listFund` ammesso, provato dal proprietario sul telefono.
- **Android**: Latest `android-v1.0.6` (versionCode 45) del 24 dicembre, tag su `b43e480`, asset `Nummo-1.0.6.apk`. Certificato `00b1c85c…0fcf` e SHA-256 `0870aa72…28a1` verificati dopo download. Blocco confermato dal proprietario.
- **Worker push** `nummo-push`: versione `d856a782` del 29 novembre con `RATE_LIMITER` (20 scritture/min per IP).
- **Pubblicato in `5b34685`:** «Salva spesa» visibile nelle finestre desktop basse (da circa 700 px), «Nessun esercente» con icona, «Filtri» più morbidi. In `9fd351a` legenda di Analisi più larga. In `93675e1` calendario desktop e «Nessun fondo attivo». Provati in Chromium.
- **Verifiche correnti:** typecheck, 689 test e build demo; `test:hybrid` 11/11 ed emulatore 36/36 prima delle modifiche UI.

## Funzioni da ricollaudare

- Preferenze: Chromium IT/EN a 390 e 1280 px, con e senza categorie e fondi. Fondo comune provato in emulatore con le Rules `127d1d1`. Resta la prova con il proprietario.
- Desktop: Nuova spesa a tutta larghezza, calendario compatto, navigazione da 244 dp e grafici di Analisi più grandi, provati in Chromium IT/EN. Restano Windows 11 e il dettaglio transazioni di `bf39ccb`.
- Lista scansioni con ricerca, barra rapida mobile e filtri desktop, provata in Chromium IT/EN a 390 e 1280 px con touch simulato e AI fittizia. Nuovo primo passo di «Scansiona acquisto», non pubblicato. Restano telefono e provider reale.
- Liste rapida e dettagliata, backup v13, categoria obbligatoria e prezzo in riga, provate in Chromium IT/EN a 320 e 1280 px. Resta il telefono.
- Termini e Informativa IT/EN provati a 320 e 1280 px. Resta l’accesso OAuth del proprietario.

## Attività aperte

- [Piano tastiera Android](docs/android-tastiera.md): Fasi 1 e 2 pubblicate (Hosting `2307dc6`, APK 1.0.0), misure Pixel 8 nella guida.
- [Cambio pagina](docs/avvio-prestazioni.md#cambio-pagina) pubblicato (`ab3091a`): barre e menu opachi, sfondo in pausa all'ingresso. Pagine nascoste e icone `<img>` pubblicate (`9a12641`), misurate sul Pixel 8.
- **Pubblicato in `3e25cf6`:** calendario e pannelli aperti a tastiera attiva non saltano più (`heightWithoutKeyboard`). In `c33b949` «Nessuna lista attiva.» senza riquadro.
- [Fascia vuota](docs/android-tastiera.md#fascia-vuota-in-chiusura) alla chiusura della tastiera: eliminata dalla 1.0.3 (`KeyboardBackdrop`). Rientro corretto nella 1.0.4; chiusura dopo il rientro nella 1.0.5 (0 su 22). Anteprima prima del blocco tolta nella 1.0.6.
- Pixel 8 con la 1.0.5: a vista splash e fogli, accesso Google, tre pulsanti.
- Valutare un contatto email nell'informativa. Foto del profilo da sostituire.
- [Misure su archivi grandi](docs/avvio-prestazioni.md#volumi-di-dati) e [storico operativo](docs/handoff-archive.md).

## Da vedere sul telefono (IT/EN)

- Backup JSON dal selettore file Android e rilettura. Trascinamento della barra rapida e distanza dalla navigazione Android (simulati in Chromium).
- Abbonamenti: nota «Abbonamenti esclusi», `paused` letto come annullato (le Rules lo ammettono ancora), «Riattiva» con scelta del giorno, «Annullati (n)» nascondibile, «Prodotti acquistati» con Indietro, nessuno sfondo animato dietro i pannelli.
- Fondi: frecce dei mesi nella scheda, «Aggiungi» e «Trasferisci» su una riga, azioni fisse nei dettagli, foto, impostazioni.
- Indietro (`window.nummoBack`): chiude lo strato in cima, poi cronologia della WebView, poi secondo piano. Provare pagine, overlay, Impostazioni e pagina iniziale.
- Tastiera con «Crea» fermo in Nuova lista e negli altri editor, editor prodotto, Filtri Uscite e note release. Da misurare: memoria nativa, batteria. Fixture: [Backup di collaudo](docs/testing/README.md) (`volume` fuori da Git).

[Audit tecnico](docs/audit-tecnico.md) · [Indice](docs/README.md)
