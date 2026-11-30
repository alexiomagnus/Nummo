# HANDOFF — Nummo

## Stato al 30 novembre 2026

- **Hosting** (`nummo-6b6e2`): deploy `0f58161` verificato. HTML e i due bundle JS identici alla build. Rules di `2263471` (con `unchecked`, `paused` ancora ammesso).
- **Android**: Latest `android-v0.3.30` (versionCode 33), tag su `67394f6`, certificato `00b1c85c…0fcf` e SHA-256 APK `eac08777…7b0d` verificati dopo download. Bundle web 0.1.0.
- **Worker push** `nummo-push`: versione `d856a782` del 29 novembre con `RATE_LIMITER` (20 scritture/min per IP; 429 verificato con una raffica).
- **Verifiche**: avviso scritture pendenti, CSP e ponte WebView vincolato all'origine. 665 test, 33 sottoprove Firestore, Chromium e APK debug su Android virtuale. [Collaudo](docs/avvio-prestazioni.md).

## Funzioni da ricollaudare

- Lista scansioni con ricerca, barra di scorrimento rapido mobile, riepilogo orizzontale dei filtri attivi su desktop e «Scansiona acquisto» con foto e screenshot. Chromium IT/EN a 390 e 1280 px, con trascinamento touch simulato e risposta AI fittizia. Restano la prova su telefono e quella con un provider reale.
- Liste: controllo duplicati in aggiunta e modifica, Invio sul totale per registrare la spesa. Collaudo Chromium IT/EN a 390 px. Scheda Blocchi stabile a 320, 390 e 1280 px.
- Termini e Informativa IT/EN verificati in Chromium a 320 e 1280 px. Resta da riprovare l'accesso Google sul sito.

## Attività aperte

- Pulizia locale: rimossi il vecchio componente giornaliero di Analisi e i simboli senza consumatori. Tema dei campi e strumenti Chromium condivisi. Il ponte conserva `showKeyboard` per i bundle precedenti. Typecheck con controllo degli inutilizzati, 664 test, 34 prove Firestore totali, build demo e APK debug riusciti. Chromium ha verificato tastiera simulata, navigazione, avvio e volumi con dati demo. Lint Android riproduce i tre errori preesistenti. Il collaudo dell’APK debug resta aperto perché l’emulatore senza accelerazione non ha completato l’avvio.
- Su GitHub, attivare «Private vulnerability reporting». Valutare un contatto email nell'informativa. Il creatore sostituirà il fotogramma usato come foto del profilo.
- [Misure su archivi di grandi dimensioni](docs/avvio-prestazioni.md#volumi-di-dati) e [storico operativo](docs/handoff-archive.md).

## Da vedere sul telefono (APK 0.3.30, IT/EN)

- nota «Abbonamenti esclusi» in Uscite; abbonamenti senza pausa (`paused` letto come annullato), «Riattiva» con scelta del giorno e «Da questo giorno»/«Come prima», sezione «Annullati (n)» nascondibile da Impostazioni → Nascondi; «Prodotti acquistati» come schermo con Indietro; nessuno sfondo animato dietro schermi e pannelli. Rules ammettono ancora `paused` (pulizia opzionale).
- Fondi senza barra del mese, frecce dei mesi nella scheda del fondo; «Aggiungi» e «Trasferisci» su una riga; azioni fisse nei dettagli dei fondi, preparazione della foto, impostazioni.
- Indietro su Android: chiude lo strato in cima (`window.nummoBack`). Se la pagina non gestisce l’azione, torna nella cronologia della WebView quando disponibile, altrimenti va in secondo piano. Provare tra pagine, overlay, Impostazioni e pagina iniziale.
- Avviso di aggiornamento e rientro WebView provati in emulazione. Su telefono provare anche tastiera in Nuova lista, Modifica esercente e Modifica spesa.
- Da misurare: fluidità a 90/120 Hz, memoria nativa, batteria. Fixture di collaudo: [Backup di collaudo](docs/testing/README.md) (`gui` in Git; `volume` resta fuori da Git per scelta).

[Audit tecnico](docs/audit-tecnico.md) · [Indice](docs/README.md)
