# HANDOFF — Nummo

## Stato al 29 novembre 2026

- **Hosting** (`nummo-6b6e2`): bundle del commit `1400409` (verificato byte per byte sul sito). Rules invariate: restano quelle di `2263471` (con `unchecked`, `paused` ancora ammesso).
- **Android**: ultima release `android-v0.3.27` (versionCode 30), certificato `00b1c85c…0fcf`, SHA-256 dell'APK `cf8faaff…3e61` (uguale a quello della release Latest), tag sul commit `1400409`. `package.json` e `app.json` (0.1.0) sono versioni del bundle web, indipendenti.
- **Verifiche locali**: `npm run check` riuscito (typecheck, 648 test e build demo). Prove Rules riuscite (25/25) il 29 novembre, dopo aver fermato il runner `npm run dev`. Prove IME e tastiera in [Avvio e prestazioni](docs/avvio-prestazioni.md#tastiera-e-ridisegni-dello-sfondo).
- **Pubblicato il 29 novembre, da vedere (320–1280 px, IT/EN)**: vibrazione su «Prodotti non acquistati» (Nuova lista e Impostazioni, APK).  Fondi senza barra del mese, sempre sul mese in corso. Le frecce dei mesi sono nella scheda del fondo («Oggi» torna al mese in corso, chiudere la scheda lo ripristina). «Aggiungi» e «Trasferisci» stanno su una riga sui telefoni.

- **Correzioni pubblicate**: barra inferiore visibile quando il ponte Android e il viewport riportano altezze diverse senza un campo di testo attivo. In Analisi il diametro resta stabile durante i cicli dei filtri. Demo Chromium verificata a 360 px (IT) e 390 px (EN), con inset Android simulati. Restano le prove su APK fisico, comprese azioni fisse nei dettagli dei fondi, preparazione della foto e impostazioni.

## Da vedere sul telefono (APK 0.3.27, 320 e 390 px, IT/EN)

- **Pubblicato il 29 novembre (`4d38929`), da vedere**: nota «Abbonamenti esclusi» in Uscite; abbonamenti senza pausa (`paused` letto come annullato in ogni lettore), «Riattiva» con scelta del giorno e «Da questo giorno»/«Come prima» (nuovo calendario, schema 3), sezione «Annullati (n)» in Abbonamenti, nascondibile da Impostazioni → Funzionalità. Prova Rules 26/26 riuscita; le Rules ammettono ancora `paused` (pulizia opzionale). Dopo: «Annullati» con le righe a 3 pt dal titolo; «Prodotti acquistati» è uno schermo con Indietro (senza trascinamento); nessuno sfondo animato dietro schermi, schede e pannelli. Verificare IT/EN su 320, 390 e 1280 px. Nessuna modifica alle Rules.

- Pubblicato il 29 novembre: Analisi (filtri aperti, anello a una categoria, barra del periodo, legenda su desktop, ciambella a tutta altezza con suggerimento sotto); «Rinnovi del mese» con conteggio; «Tutte le operazioni» a schede; «Pagina iniziale» in Funzionalità; virgola negli importi (caret su Gboard); Scansiona e Template al primo avvio; suggerimenti Esercente; fotocamera (scatto, ferma finché la foto è pronta); `unchecked` nelle liste; «Azzera filtri»; Uscite con gli stessi «Filtri» a ogni larghezza.
- Indietro su Android: chiude lo strato in cima (`window.nummoBack`), senza strati l'app va in secondo piano. Provare tra pagine, da overlay, Impostazioni e pagina iniziale.
- Avviso di aggiornamento (da versione precedente, «Più tardi», Indietro), rientro in primo piano della WebView, tastiera in Nuova lista e Modifica spesa.
- Da misurare: fluidità a 90/120 Hz, memoria nativa, batteria.

[Indice delle guide e degli archivi](docs/README.md)
