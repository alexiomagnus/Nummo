# HANDOFF — Nummo

## Stato al 29 novembre 2026

- **Hosting** (`nummo-6b6e2`): bundle del commit `aed9881` (verificato byte per byte sul sito). Rules invariate: restano quelle di `2263471` (con `unchecked`, `paused` ancora ammesso).
- **Android**: ultima release `android-v0.3.28` (versionCode 31), certificato `00b1c85c…0fcf`, SHA-256 dell'APK `d94ea93f…e7c4` (uguale a quello della release Latest), tag sul commit `b9f327c`. `package.json` e `app.json` (0.1.0) sono versioni del bundle web, indipendenti.
- **Verifiche locali**: `npm run check` riuscito (typecheck, 656 test e build demo). Esito Rules registrato il 29 novembre: 25 sottoprove riuscite dopo aver fermato `npm run dev` (26 test contando il test contenitore). Prove IME e tastiera in [Avvio e prestazioni](docs/avvio-prestazioni.md#tastiera-e-ridisegni-dello-sfondo).
- **Correzioni pubblicate**: barra inferiore visibile quando il ponte Android e il viewport riportano altezze diverse senza un campo di testo attivo. In Analisi il diametro resta stabile durante i cicli dei filtri. Demo Chromium verificata a 360 px (IT) e 390 px (EN), con inset Android simulati.

- **Pubblicato su Hosting**: ricerca nascosta in Spese quando non ci sono voci da cercare. In Abbonamenti il riepilogo del mese compare solo se contiene rinnovi o pagamenti. Il dettaglio fondo su telefono ha un riepilogo più compatto e azioni fisse in basso. Demo Chromium verificata a 320 px (IT), 390 e 1280 px (EN).

- In Nuova spesa, «Template» compare anche con l’elenco vuoto quando la funzione è attiva.

- **Pubblicato su Hosting**: «Mostra altre spese» occupa la stessa larghezza delle card in Uscite.

- **Pubblicato su Hosting**: salto fluttuante con comparsa morbida nei pannelli con liste lunghe, anche in Uscite, nel dettaglio lista della spesa, in Analisi (solo Barre) e nei rinnovi del mese. Il pulsante si nasconde in cima e si disattiva da Impostazioni → Funzionalità. Verificato in Chromium a 320 px (IT), 390 e 1280 px (EN).

## Modifiche locali da pubblicare

- Salto in Lista scontrini, Esercenti e Analisi con ciambella e blocchi, modifica esercente a tutta altezza, selettori dei movimenti con nomi dei fondi, sezione Liste con scelta disabilitata a pagina spenta. Vibrazione tolta da Spese/Abbonamenti, schede Barre e «Prodotti non acquistati». Salto, editor, selettori Fondi e impostazioni Liste provati in Chromium a 320 px (IT) e 390 px (EN).

- Prestazioni con molti dati: `WindowedList` (Altre categorie da 19,4 s a 0,27 s), import fino a 64 MB, fondi ed esercenti più rapidi. Uscite resta 1,7–2,8 s con 1.400 spese nel mese. [Volumi](docs/avvio-prestazioni.md#volumi-di-dati).

## Da vedere sul telefono (APK 0.3.28, 320, 390 e 1280 px, IT/EN)

- **Pubblicato il 29 novembre (`4d38929`, `1400409`)**: nota «Abbonamenti esclusi» in Uscite; abbonamenti senza pausa (`paused` letto come annullato), «Riattiva» con scelta del giorno e «Da questo giorno»/«Come prima», sezione «Annullati (n)» nascondibile da Impostazioni → Funzionalità; «Prodotti acquistati» come schermo con Indietro; nessuno sfondo animato dietro schermi e pannelli. Rules ammettono ancora `paused` (pulizia opzionale).
- Fondi senza barra del mese, frecce dei mesi nella scheda del fondo; «Aggiungi» e «Trasferisci» su una riga; azioni fisse nei dettagli dei fondi, preparazione della foto, impostazioni.
- Indietro su Android: chiude lo strato in cima (`window.nummoBack`). Se la pagina non gestisce l’azione, torna nella cronologia della WebView quando disponibile, altrimenti va in secondo piano. Provare tra pagine, overlay, Impostazioni e pagina iniziale.
- Avviso di aggiornamento, rientro in primo piano della WebView, tastiera in Nuova lista e Modifica spesa.
- Da misurare: fluidità a 90/120 Hz, memoria nativa, batteria. Fixture di collaudo: [Backup di collaudo](docs/testing/README.md) (`gui` e `volume`; il secondo non è ancora in Git).

[Indice delle guide e degli archivi](docs/README.md)
