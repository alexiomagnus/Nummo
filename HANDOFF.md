# HANDOFF — Nummo

## Stato al 19 dicembre 2026

- **Produzione** (`nummo-6b6e2`): Hosting `05fdf48` verificato (HTML, offline, SW e 2 bundle). Rules `d71e446` ammettono prezzi e fondo comune. Locale: compatibilità `listFund`.
- **Android**: Latest `android-v0.3.33` (versionCode 36), tag su `473269e`. Certificato `00b1c85c…0fcf` e SHA-256 APK `06b22833…26e1` verificati dopo download. Bundle web 0.1.0.
- **Worker push** `nummo-push`: versione `d856a782` del 29 novembre con `RATE_LIMITER` (20 scritture/min per IP).
- **Verifiche 0.3.33**: check (668 test), emulatore Firestore (35), build cloud, build firmata e lint release. Chromium IT/EN per Uscite, frequenza, storico, Lista scansioni e dettaglio mensile degli abbonamenti. [Collaudo](docs/avvio-prestazioni.md).

## Funzioni da ricollaudare

- Preferenze: Chromium IT/EN a 390 e 1280 px con e senza categorie e fondi. Fondo comune provato con Firestore (35 test) e Rules `d71e446`. Resta la prova con il proprietario.

- Desktop: Nuova spesa a tutta larghezza, calendario compatto con OK in fondo, pannello chiaro tenue, navigazione da 244 dp e grafici di Analisi più grandi. Uscite e Analisi provati in Chromium IT/EN. Restano Windows 11 e collaudo UI del dettaglio transazioni di `bf39ccb`.

- Lista scansioni con ricerca, barra rapida mobile e filtri orizzontali su desktop. Card di scansione e calendario desktop compatto provati in Chromium IT/EN a 390 e 1280 px, con touch simulato e AI fittizia. Restano la prova su telefono e quella con un provider reale. Dettagli scansione e spesa e separatore `|` verificati in Chromium IT/EN a 390 px.
- Liste: rapida e dettagliata, backup v13. Build cloud e 35 test Firestore. Categoria obbligatoria, fondo facoltativo e prezzo in riga. Su desktop, «Aggiungi» a destra dei campi. Collaudo Chromium IT/EN a 320 e 1280 px. Resta la prova su telefono.
- Termini e Informativa IT/EN provati a 320 e 1280 px. Resta l’accesso OAuth del proprietario. Lingua e formato ora verificati in Chromium IT/EN.

## Attività aperte

- Restano tre avvisi Lint e la prova su Pixel 8 con APK firmato. Includere tastiera numerica/testuale e tre pulsanti.
- Su GitHub, attivare «Private vulnerability reporting». Valutare un contatto email nell'informativa. Il creatore sostituirà il fotogramma usato come foto del profilo.
- [Misure su archivi di grandi dimensioni](docs/avvio-prestazioni.md#volumi-di-dati) e [storico operativo](docs/handoff-archive.md).

## Da vedere sul telefono (IT/EN)

- Salvare un backup JSON dal selettore file Android e rileggere il file. Verificare trascinamento della barra rapida e distanza dalla navigazione Android. Il trascinamento simulato e la visibilità della barra nativa tra mobile e desktop passano in Chromium.
- nota «Abbonamenti esclusi» in Uscite; abbonamenti senza pausa (`paused` letto come annullato), «Riattiva» con scelta del giorno e «Da questo giorno»/«Come prima», sezione «Annullati (n)» nascondibile da Impostazioni → Nascondi; «Prodotti acquistati» come schermo con Indietro; nessuno sfondo animato dietro schermi e pannelli. Rules ammettono ancora `paused` (pulizia opzionale).
- Fondi senza barra del mese, frecce dei mesi nella scheda del fondo; «Aggiungi» e «Trasferisci» su una riga; azioni fisse nei dettagli dei fondi, preparazione della foto, impostazioni.
- Indietro su Android: chiude lo strato in cima (`window.nummoBack`). Se la pagina non gestisce l’azione, torna nella cronologia della WebView quando disponibile, altrimenti va in secondo piano. Provare tra pagine, overlay, Impostazioni e pagina iniziale.
- Hybrid avviato e arrestato con export confermato. Hosting: tastiera, editor prodotto, Filtri Uscite e note release. Ponte BYOF Android da pubblicare. Check 671, Chromium IT/EN, build debug e cloud. Restano prova fisica e progetto personale.
- Da misurare: fluidità a 90/120 Hz, memoria nativa, batteria. Fixture di collaudo: [Backup di collaudo](docs/testing/README.md) (`gui` in Git; `volume` resta fuori da Git per scelta).

[Audit tecnico](docs/audit-tecnico.md) · [Indice](docs/README.md)
