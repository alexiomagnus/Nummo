# HANDOFF — Nummo

## Stato al 29 novembre 2026

- **Hosting** (`nummo-6b6e2`): serve il bundle del commit `d36fa68` (file JS `index-b23c8013…`, verificato sul sito dopo il deploy). Le Rules attive coincidono con quelle pubblicate con `883dfba`. Il bundle include la ricerca di Spese solo per nome e le tre icone del grafico accanto al totale in Analisi, da vedere sul telefono a 320 e 390 px, IT/EN.
- **Android**: ultima release attestata `android-v0.3.23` (versionCode 26, checksum SHA-256, certificato uguale a 0.3.22). Il checkout contiene 0.3.24 (versionCode 27), tag locale `android-v0.3.24` su `78159de`. Pubblicazione su GitHub da confermare. `package.json` e `app.json` (0.1.0) sono versioni del bundle web, indipendenti.
- **Verifiche locali**: typecheck e 637 test riusciti. Le 25 prove delle Rules sugli emulatori demo risalgono a `883dfba`. Prove IME, tastiera e transizioni in [Avvio e prestazioni](docs/avvio-prestazioni.md#tastiera-e-ridisegni-dello-sfondo). Guida verificata in Chromium a 320, 390 e 1280 px, IT/EN, tema chiaro e scuro.
- **Funzioni recenti**: Uscite con barra `< mese >` per vista. Spese mostra «Speso nel mese» e le spese del mese scelto. La ricerca per nome attraversa tutti i mesi. Abbonamenti mostra la scheda del mese anche a zero. Le impostazioni locali consentono fondi preferiti distinti per Nuova spesa e Nuova lista. Analisi ha periodi Settimana, Mese, Anno e filtri chiusi. Fondi apre «Aggiungi» e «Trasferisci» a piena altezza. Liste registra la spesa dalla pagina della lista, con fondo opzionale accettato dalle due copie delle Rules.

Analisi mantiene ferme le frecce del periodo e usa la vibrazione al cambio del grafico. In Chromium, Ciambella e Blocchi rientrano sopra la navigazione a 320×740 IT e 390×740 EN. Verificati anche frecce, ponte aptico simulato, scheda rinnovi a zero e fondo precompilato per Nuova lista. Da provare sulla WebView Android.

## Verifiche aperte

- Su telefono: avviso di aggiornamento (da versione precedente, «Più tardi», Indietro, ordine rispetto al blocco), rientro in primo piano della WebView, tastiera in Nuova lista e Modifica spesa. Se c'è ritardo, misurare viewport e transizioni.
- Da misurare: fluidità a 90/120 Hz, memoria nativa, batteria.
- Da vedere: campi opachi in tema chiaro e AMOLED, pillola e FAB sopra la maniglia, fotocamera, pannelli a metà e interi, spunta immediata nelle liste, cambio tema a cerchio, nuove viste Uscite, Analisi e Fondi.

[Indice delle guide e degli archivi](docs/README.md)
