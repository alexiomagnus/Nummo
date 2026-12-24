# HANDOFF — Nummo

## Stato al 24 dicembre 2026

- **Produzione** (`nummo-6b6e2`): Hosting `73ba95d` pubblicato il 24 dicembre e verificato (18 file). Rules `29718d3` pubblicate il 24 dicembre (liste registrate non modificabili), da provare con il proprietario.
- **Android**: Latest `android-v1.0.15` (versionCode 54) del 24 dicembre, asset `Nummo-1.0.15.apk`, icona "Pixel art" (ID `original`). Certificato `00b1c85c…0fcf` e SHA-256 `c0e4d9d8…7403` verificati dopo download. Da 1.0.7 a 1.0.8 provato in emulatore, resta il telefono.
- **Worker push** `nummo-push`: versione `c0ce2fef` (`da4e462`) del 24 dicembre, chiede la [prova di possesso](docs/notifiche-push.md#come-funziona) e accetta l’[avviso di budget](docs/notifiche-push.md#come-funziona). `RATE_LIMITER`: 20 scritture/min per IP.
- Avviso di budget provato in emulatore Android 15. Resta la consegna reale.
- Sito senza progetto Firebase (`6013129`): la configurazione va incollata su ogni dispositivo.
- **Verifiche correnti**: 714 test e build su `73ba95d`, emulatore 40/40 su `29718d3`; hybrid 11/11 e accesso Google (proprietario) su `5a991b8`. Blocco del tema durante la dissolvenza provato dal proprietario sul telefono.

## Funzioni da ricollaudare

- Novità 1.0.14 e 1.0.15: menu a tutta larghezza, scelte e fotocamera animate, provati in Chromium. Resta il telefono, anche per splash da 900 ms e icona "Pixel art" ingrandita nel launcher.
- Preferenze: Chromium IT/EN a 390 e 1280 px, con e senza categorie e fondi. Fondo comune provato in emulatore con le Rules `127d1d1`. Resta la prova con il proprietario.
- Desktop: Nuova spesa a tutta larghezza, calendario compatto, navigazione da 244 dp e grafici di Analisi più grandi. Restano Windows 11 e dettaglio transazioni.
- Lista scansioni con ricerca, barra rapida mobile e filtri desktop, provata in Chromium IT/EN a 390 e 1280 px con touch simulato e AI fittizia. Nuovo primo passo di "Scansiona acquisto" pubblicato in `2e521f0`. Restano telefono e provider reale.
- Liste rapida e dettagliata, backup v13, categoria obbligatoria e prezzo in riga, provate in Chromium IT/EN a 320 e 1280 px. Resta il telefono.
- Termini e Informativa IT/EN provati a 320 e 1280 px. Resta l’accesso OAuth del proprietario.
- Easter egg (3 secondi sulla scheda Nummo in Info), Campo minato e suggerimenti di Descrizione: resta il telefono.

## Attività aperte

- Pannello "Modifica esercente": sale con la tastiera, misurato in Chromium con il ponte simulato. Da vedere sul telefono.
- Vibrazione e barra di scorrimento dalla 1.0.9 alla 1.0.15: nessuna prova sul telefono o in emulatore Android.
- Pixel 8: a vista splash e fogli, accesso Google, tre pulsanti ([App Android e tastiera](docs/android-tastiera.md)).
- `f7ff96d`: riga in fondo, camera, dialoghi.
- Audit Android: A1-A4 corretti in locale, provati in emulatore. Da pubblicare: Hosting, poi APK 1.0.16. Restano M1-M4, B1-B7.
- Audit: nessun rilievo aperto (R3 e S6 accettati). R5: da provare con due dispositivi. R6: resta Avanzata.
- Valutare un contatto email nell'informativa.
- [Misure su archivi grandi](docs/avvio-prestazioni.md#volumi-di-dati) e [storico operativo](docs/handoff-archive.md).

## Da vedere sul telefono (IT/EN)

- Backup JSON e CSV dal selettore file. Barra rapida: trascinamento.
- Abbonamenti: `paused` letto come annullato (le Rules lo ammettono ancora), "Riattiva" con scelta del giorno, "Annullati (n)" nascondibile, "Prodotti acquistati" con Indietro, nessuno sfondo animato dietro i pannelli.
- Fondi: frecce dei mesi nella scheda, "Aggiungi" e "Trasferisci" su una riga, azioni fisse nei dettagli, foto, impostazioni.
- Indietro (`window.nummoBack`): chiude lo strato in cima, poi cronologia della WebView, poi secondo piano. Provare pagine, overlay, Impostazioni e pagina iniziale.
- Tastiera con "Crea" fermo in Nuova lista e negli altri editor, editor prodotto, Filtri Uscite e note release. Da misurare: memoria nativa, batteria. Fixture: [Backup di collaudo](docs/testing/README.md) (`volume` fuori da Git).

[Audit tecnico](docs/audit-tecnico.md) · [Indice](docs/README.md)
