# HANDOFF — Nummo

## Stato al 29 novembre 2026

- Firebase Hosting (`nummo-6b6e2`) serve il bundle del commit `101e9e5`, verificato dopo il deploy (stesso file JS di `dist/`). Nei dettagli di spese e abbonamenti il cerchio dell’icona misura 76 px e il simbolo di categoria 44 px. Le Rules Firestore attive coincidono con quelle pubblicate con `883dfba`. Verificati 634 test locali e, per le Rules, 25 test sugli emulatori demo.
- L’ultima release APK attestata è `android-v0.3.23` (versionCode **26**), con checksum SHA-256 e certificato coincidente con 0.3.22. La WebView carica il sito pubblicato.
- `npm run check` documentato per la release Android 0.3.23: typecheck, 632 test e build demo riusciti. La suite emulatori non è stata rieseguita per quella release, che non cambiava accesso dati o Rules.
- Chromium ha verificato le tre schede di configurazione dell'abbonamento a 390×844 e 1280×900. Tastiera e transizioni sono state misurate in emulazione. Procedura e risultati in [Avvio e prestazioni](docs/avvio-prestazioni.md#tastiera-e-ridisegni-dello-sfondo).
- Il checkout contiene Android **0.3.24**, versionCode **27**, con tag locale `android-v0.3.24` sul commit `78159de`. Pubblicazione dell’APK su GitHub da confermare. `npm run check` ha superato typecheck, 633 test e build demo. Prove IME su Android 15 emulato con Gboard, navigazione gestuale e a tre pulsanti, nei temi scuro e chiaro e in IT/EN. Tracce e limiti in [Avvio e prestazioni](docs/avvio-prestazioni.md#tastiera-e-ridisegni-dello-sfondo).

- In Analisi, il dettaglio separa il numero di transazioni dal totale con `|` e usa una superficie opaca sotto le righe. In Aspetto, l’intensità dello sfondo è regolabile (40% predefinito). In Info, «Cos'è Nummo» usa una card opaca e il pulsante finale «Torna indietro» occupa tutta la larghezza disponibile. `npm run check` riuscito. Guida verificata in Chromium a 320, 390 e 1280 px, in italiano e inglese, in tema chiaro e scuro.
- Lo stesso layout della guida vale prima dell'accesso. Nell'editor dei fondi, colori, icone, saldo iniziale, ricarica e budget hanno ciascuno una card. `npm run check` riuscito con 633 test.

- Su smartphone, Template in Nuova spesa e Fondo nei moduli si aprono a piena altezza. Nelle Notifiche le tre card dell’orario sono nello stesso gruppo «Orario delle notifiche».

- In Aspetto, AMOLED si mostra con il tema scuro effettivo. I pulsanti di ripristino dei predefiniti e di reimpostazione usano il pulsante tonale. In Info, sezione Progetto e guida entrano con dissolvenza e scorrimento breve, con supporto al movimento ridotto.

- Liste: registrazione diretta dalla pagina della lista con prodotti, fondo salvato nell’editor e archivio conservato dopo l’eliminazione della spesa. Le due copie delle Rules accettano il campo fondo opzionale.

- In locale, «Cos’è Nummo» ha un contorno e la shell rivaluta la tastiera al ritorno in primo piano. Typecheck, 634 test e build demo riusciti. Da verificare il rientro nella WebView su telefono.

- Uscite: barra `< mese >` per vista (mesi indipendenti). Spese mostra il mese scelto, o tutti con una ricerca. Abbonamenti ha la card «Rinnovi del mese». Analisi: periodi Settimana, Mese, Anno con frecce, filtri chiusi di default. Fondi: «Aggiungi» e «Trasferisci» a piena altezza. `npm run check` con 637 test. Da vedere sul telefono.

## Verifiche aperte

- Su telefono, partire da una versione precedente e verificare l'avviso di aggiornamento, «Più tardi», Indietro e l'ordine rispetto al blocco dell'app.
- Controllare la tastiera della WebView in Nuova lista e Modifica spesa. Se c'è ritardo, misurare viewport e transizioni sul dispositivo. Restano da misurare anche fluidità a 90/120 Hz, memoria nativa e batteria.
- Verificare campi opachi anche in tema chiaro e AMOLED, pillola e FAB sopra la maniglia, inquadratura della fotocamera, pannelli a metà e interi, spunta immediata nelle liste e cambio tema a cerchio.

[Indice delle guide e degli archivi](docs/README.md)
