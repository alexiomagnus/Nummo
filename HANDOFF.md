# HANDOFF — Nummo

## Stato al 1 dicembre 2026

- **Hosting** (`nummo-6b6e2`): deploy `65d4ecc` verificato. HTML e i due bundle JS identici alla build. Rules di `2263471` (con `unchecked`, `paused` ancora ammesso).
- **Android**: Latest `android-v0.3.32` (versionCode 35), tag su `65d4ecc`, certificato `00b1c85c…0fcf` e SHA-256 APK `b829a42c…118d` verificati dopo download. Bundle web 0.1.0.
- **Worker push** `nummo-push`: versione `d856a782` del 29 novembre con `RATE_LIMITER` (20 scritture/min per IP; 429 verificato con una raffica).
- **Verifiche 0.3.32**: typecheck, 666 test Node, build demo e cloud, build firmata e lint release. Chromium IT/EN ha verificato transizioni, viewport e salti fino a 10.000 righe. Nella WebView emulata con APK debug sono passati autofocus e Indietro per Nuova lista e Modifica esercente. [Collaudo](docs/avvio-prestazioni.md).

## Funzioni da ricollaudare

- Modifiche locali a Uscite, frequenza, storico e barra mobile verificate in Chromium IT/EN. Export Android corretto, APK debug compilato. Da collaudare il selettore file su telefono. Preferenze sincronizzate in Avanzata con le nuove Rules personali. Check 668 test, emulatore 35 e controlli UI in Chromium IT/EN. Rinnovi mensili divisi tra pagati e futuri.
- Lista scansioni con ricerca, barra di scorrimento rapido mobile, riepilogo orizzontale dei filtri attivi su desktop e «Scansiona acquisto» con foto e screenshot. Chromium IT/EN a 390 e 1280 px, con trascinamento touch simulato e risposta AI fittizia. Restano la prova su telefono e quella con un provider reale.
- Liste: controllo duplicati in aggiunta e modifica, Invio sul totale per registrare la spesa. Collaudo Chromium IT/EN a 390 px. Scheda Blocchi stabile a 320, 390 e 1280 px.
- Termini e Informativa IT/EN verificati in Chromium a 320 e 1280 px. Il sito live apre la pagina OAuth di Google. Resta da completare l’accesso con il proprietario.

## Attività aperte

- Restano tre avvisi Lint e la prova su Pixel 8 con APK firmato. Includere il passaggio da tastiera numerica a testuale e la navigazione a tre pulsanti.
- Su GitHub, attivare «Private vulnerability reporting». Valutare un contatto email nell'informativa. Il creatore sostituirà il fotogramma usato come foto del profilo.
- [Misure su archivi di grandi dimensioni](docs/avvio-prestazioni.md#volumi-di-dati) e [storico operativo](docs/handoff-archive.md).

## Da vedere sul telefono (APK 0.3.32, IT/EN)

- Nella prossima build web, verificare la barra di scorrimento rapido ridisegnata sul bordo destro, inclusi il trascinamento e la distanza dalla navigazione Android. Check locale passato (666 test) e trascinamento simulato in Chromium IT/EN a 390 e 320 px. Barra nativa nascosta nelle pagine e liste in layout mobile, verificata a 412 e 320 px con ripristino dello stile desktop a 1280 px.
- nota «Abbonamenti esclusi» in Uscite; abbonamenti senza pausa (`paused` letto come annullato), «Riattiva» con scelta del giorno e «Da questo giorno»/«Come prima», sezione «Annullati (n)» nascondibile da Impostazioni → Nascondi; «Prodotti acquistati» come schermo con Indietro; nessuno sfondo animato dietro schermi e pannelli. Rules ammettono ancora `paused` (pulizia opzionale).
- Fondi senza barra del mese, frecce dei mesi nella scheda del fondo; «Aggiungi» e «Trasferisci» su una riga; azioni fisse nei dettagli dei fondi, preparazione della foto, impostazioni.
- Indietro su Android: chiude lo strato in cima (`window.nummoBack`). Se la pagina non gestisce l’azione, torna nella cronologia della WebView quando disponibile, altrimenti va in secondo piano. Provare tra pagine, overlay, Impostazioni e pagina iniziale.
- Avviso di aggiornamento e rientro WebView provati in emulazione. Su telefono provare anche tastiera in Nuova lista, Modifica esercente e Modifica spesa.
- Da misurare: fluidità a 90/120 Hz, memoria nativa, batteria. Fixture di collaudo: [Backup di collaudo](docs/testing/README.md) (`gui` in Git; `volume` resta fuori da Git per scelta).

[Audit tecnico](docs/audit-tecnico.md) · [Indice](docs/README.md)
