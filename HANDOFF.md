# HANDOFF — Nummo

## Stato al 29 novembre 2026

- **Hosting** (`nummo-6b6e2`): serve il bundle del commit `2263471` (`index-b5791781…`), verificato sul sito. Rules attive: quelle di `2263471` (con `unchecked`), pubblicate prima di Hosting.
- **Android**: ultima release `android-v0.3.25` (versionCode 28), firmata con il certificato `00b1c85c…0fcf` (`apksigner`), SHA-256 dell'APK `01ced325…fb22`, uguale a quello scaricato dalla release. `package.json` e `app.json` (0.1.0) sono versioni del bundle web, indipendenti.
- **Verifiche locali**: typecheck e 643 test riusciti. Prove Rules sugli emulatori: da rifare (porta occupata). Prove IME, tastiera e transizioni in [Avvio e prestazioni](docs/avvio-prestazioni.md#tastiera-e-ridisegni-dello-sfondo). Guida verificata in Chromium (320, 390, 1280 px, IT/EN).
- **Pubblicate il 29 novembre, ancora da vedere sul telefono** (da vedere a 320 e 390 px, IT/EN): Analisi con «Filtri» aperti non rimpicciolisce il grafico; anello senza giunzione con una sola categoria e senza fotogramma vuoto al cambio mese; conteggio accanto all'importo in «Rinnovi del mese»; «Tutte le operazioni» come gruppo di schede; «Pagina iniziale» in Impostazioni → Funzionalità; la virgola negli importi aggiunge `00` selezionati (caret da provare su Gboard); «Filtri» di Analisi con il fondo della scheda; Scansiona e Template insieme al primo avvio (provare su Pixel 8 e con Ctrl+Maiusc+R); scheda dei suggerimenti Esercente; animazione di apertura e scatto della fotocamera.
- **Pubblicate il 29 novembre, ancora da vedere sul telefono e da desktop** (320, 390, 768, 1280 px, IT/EN): barra `< periodo >` più grande (64 dp da medio in su), senza scheda; Uscite con gli stessi «Filtri» del telefono a ogni larghezza; spazio uguale sotto la ciambella di Analisi.
- **Indietro su Android (da provare sull'APK 0.3.25)**: la pagina chiude lo strato in cima (`window.nummoBack`); senza strati l'app va in secondo piano. Provare: Indietro tra le pagine, da overlay e Impostazioni, e dalla pagina iniziale. Suggerimento sotto la ciambella di Analisi più distante dalla barra (da vedere a 320 e 390 px, IT/EN).
- **Analisi da desktop (da vedere a 1280 e 1920 px, IT/EN, chiaro e scuro)**: barra del periodo nella riga del totale, legenda accanto a ciambella e blocchi; legenda senza scheda a ogni larghezza. Su telefono ciambella più grande, con suggerimento e «Mostra transazioni» sotto, da raggiungere scorrendo (da vedere a 320 e 390 px).
- **Pubblicato il 29 novembre, da vedere sul telefono**: `unchecked` in Nuova/Modifica lista, predefinito in Funzionalità; avvio sulla pagina scelta, fotocamera ferma finché la foto è pronta (APK), «Azzera filtri» ovale, ciambella ferma con «Filtri» aperti, «Abbonamenti esclusi».
- **Funzioni recenti**: Uscite con barra `< mese >` per vista. Spese mostra «Speso nel mese». Abbonamenti mostra la scheda del mese anche a zero. Un solo fondo preferito, per Nuova spesa e Nuova lista. Analisi ha periodi Settimana, Mese, Anno e filtri chiusi. Liste registra la spesa dalla pagina della lista, con fondo opzionale accettato dalle due copie delle Rules.

Analisi mantiene ferme le frecce del periodo e usa la vibrazione al cambio del grafico. In Chromium, Ciambella e Blocchi rientrano sopra la navigazione a 320×740 IT e 390×740 EN. Verificati anche frecce, ponte aptico simulato, scheda rinnovi a zero e fondo precompilato per Nuova lista. Da provare sulla WebView Android.

## Verifiche aperte

- Su telefono: avviso di aggiornamento (da versione precedente, «Più tardi», Indietro, ordine rispetto al blocco), rientro in primo piano della WebView, tastiera in Nuova lista e Modifica spesa. Se c'è ritardo, misurare viewport e transizioni.
- Da misurare: fluidità a 90/120 Hz, memoria nativa, batteria.
- Da vedere: campi opachi in tema chiaro e AMOLED, pillola e FAB sopra la maniglia, fotocamera, pannelli a metà e interi, spunta immediata nelle liste, cambio tema a cerchio, nuove viste Uscite, Analisi e Fondi.

[Indice delle guide e degli archivi](docs/README.md)
