# HANDOFF — Nummo

## Stato al 30 novembre 2026

- **Hosting** (`nummo-6b6e2`): deploy `b045f8d` verificato. HTML e i due bundle JS identici alla build. Rules di `2263471` (con `unchecked`, `paused` ancora ammesso).
- **Android**: Latest `android-v0.3.31` (versionCode 34), tag su `f8dcbd4`, certificato `00b1c85c…0fcf` e SHA-256 APK `54a212e0…913c` verificati dopo download. Bundle web 0.1.0.
- **Worker push** `nummo-push`: versione `d856a782` del 29 novembre con `RATE_LIMITER` (20 scritture/min per IP; 429 verificato con una raffica).
- **Verifiche della pulizia**: typecheck con controllo degli inutilizzati, 664 test Node, 34 prove Firestore totali, build demo e APK debug riusciti. Chromium ha verificato tastiera simulata, navigazione, avvio e volumi con dati demo. Il ponte conserva `showKeyboard` per i bundle precedenti. [Collaudo](docs/avvio-prestazioni.md).

## Funzioni da ricollaudare

- Lista scansioni con ricerca, barra di scorrimento rapido mobile, riepilogo orizzontale dei filtri attivi su desktop e «Scansiona acquisto» con foto e screenshot. Chromium IT/EN a 390 e 1280 px, con trascinamento touch simulato e risposta AI fittizia. Restano la prova su telefono e quella con un provider reale.
- Liste: controllo duplicati in aggiunta e modifica, Invio sul totale per registrare la spesa. Collaudo Chromium IT/EN a 390 px. Scheda Blocchi stabile a 320, 390 e 1280 px.
- Termini e Informativa IT/EN verificati in Chromium a 320 e 1280 px. Il sito live apre la pagina OAuth di Google. Resta da completare l’accesso con il proprietario.

## Attività aperte

- In locale, cornice responsiva per le transizioni, margini IME coordinati e salti con righe già montate. Collaudo Chromium IT/EN fino a 10.000 righe e Android virtuale con APK debug. Restano la pubblicazione autorizzata e la prova su telefono. [Misure](docs/avvio-prestazioni.md).

- Build e Lint Android passano per debug e release. Nell’emulatore Android accelerato con APK debug, un tap su Importo apre l’IME e Indietro ripristina la WebView. Verificata anche la chiusura di Nuova lista con Indietro. Restano tre avvisi Lint e la prova su telefono con l’APK firmato.
- Su GitHub, attivare «Private vulnerability reporting». Valutare un contatto email nell'informativa. Il creatore sostituirà il fotogramma usato come foto del profilo.
- [Misure su archivi di grandi dimensioni](docs/avvio-prestazioni.md#volumi-di-dati) e [storico operativo](docs/handoff-archive.md).

## Da vedere sul telefono (APK 0.3.31, IT/EN)

- nota «Abbonamenti esclusi» in Uscite; abbonamenti senza pausa (`paused` letto come annullato), «Riattiva» con scelta del giorno e «Da questo giorno»/«Come prima», sezione «Annullati (n)» nascondibile da Impostazioni → Nascondi; «Prodotti acquistati» come schermo con Indietro; nessuno sfondo animato dietro schermi e pannelli. Rules ammettono ancora `paused` (pulizia opzionale).
- Fondi senza barra del mese, frecce dei mesi nella scheda del fondo; «Aggiungi» e «Trasferisci» su una riga; azioni fisse nei dettagli dei fondi, preparazione della foto, impostazioni.
- Indietro su Android: chiude lo strato in cima (`window.nummoBack`). Se la pagina non gestisce l’azione, torna nella cronologia della WebView quando disponibile, altrimenti va in secondo piano. Provare tra pagine, overlay, Impostazioni e pagina iniziale.
- Avviso di aggiornamento e rientro WebView provati in emulazione. Su telefono provare anche tastiera in Nuova lista, Modifica esercente e Modifica spesa.
- Da misurare: fluidità a 90/120 Hz, memoria nativa, batteria. Fixture di collaudo: [Backup di collaudo](docs/testing/README.md) (`gui` in Git; `volume` resta fuori da Git per scelta).

[Audit tecnico](docs/audit-tecnico.md) · [Indice](docs/README.md)
