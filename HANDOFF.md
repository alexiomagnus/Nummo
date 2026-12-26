# HANDOFF — Nummo

## Stato al 26 dicembre 2026

- **Produzione** (`nummo-6b6e2`): Hosting `2147347` e Rules `f42f5dc` pubblicati il 26 dicembre, file online verificati. Rules da provare con il proprietario.
- **Android**: Latest `android-v1.0.17` (versionCode 56) del 25 dicembre, icona "Pixel art" (ID `original`). SHA-256 e aggiornamento verificati.
- **Worker push** `nummo-push`: versione `c0ce2fef` (`da4e462`) del 24 dicembre, [possesso e avviso di budget](docs/notifiche-push.md#come-funziona), resta la consegna reale.
- **Pubblicate**: [spese condivise](docs/funzionalita.md#spese-condivise), fase 1, e interruttore "Pagina Fondi". Restano Avanzata e telefono. Fase 2 (accesso di altri) non approvata.
- Sito senza progetto Firebase (`6013129`): la configurazione va incollata su ogni dispositivo.
- **Pubblicati**: [cambio pagina](reports/qa/prestazioni-2026-12-25.md) e Filtri più rapidi, resta il giudizio del proprietario. "Scartare le modifiche?" nei template, provato sul telefono. Templates a griglia, nuovo template in uno schermo e suggerimenti nascondibili, resta il telefono.
- Pubblicati, resta il telefono: `AddCard`, arresto dello sfondo, Esercenti a tessere, Categorie a griglia, `PaperReceipt`, "Salva spesa" sopra la barra, `SnowPile` con Filtri e su desktop, `TipNote`, neve a grumi, `DeleteBox`, Nuova spesa, `TextField`, menu.
- Pubblicati, da provare: neve in Analisi, "Periodo", linea in Frequenza, persone, totale ricerca, scheda del fondo, pannelli, nomi predefiniti, Fondi.
- [Audit desktop](reports/qa/audit-desktop-linux-2026-12-25.md) e [tour](docs/interfaccia.md): restano Android e iPhone.
- Verifiche: typecheck, 787 test, build demo, emulatore 42 (`tests/audit/emulator.mjs`). Condivise: Chromium, Standard, IT 320 e EN 1280 px. Hybrid: `034d716`.

## Funzioni da ricollaudare

- Novità 1.0.14-15: menu a tutta larghezza, scelte e fotocamera animate: resta il telefono, anche per splash da 900 ms e icona "Pixel art" ingrandita nel launcher.
- Preferenze: Chromium IT/EN a 390 e 1280 px, con e senza categorie e fondi. Fondo comune provato in emulatore con le Rules `127d1d1`. Resta la prova con il proprietario.
- Desktop: calendario compatto, navigazione da 244 dp e grafici di Analisi più grandi. Resta Windows 11.
- Ricerca scansioni, barra rapida mobile, filtri desktop e primo passo di "Scansiona acquisto": restano telefono e provider reale.
- Liste rapida e dettagliata, backup v13, categoria obbligatoria e prezzo in riga: resta il telefono.
- Termini e Informativa: resta l’accesso OAuth del proprietario.
- Easter egg (3 secondi su Nummo in Info), Campo minato e suggerimenti di Descrizione: resta il telefono.

## Attività aperte

- "Modifica esercente": sale con la tastiera. Resta il telefono.
- Barra di scorrimento e suoi scatti (1.0.9-1.0.15): nessuna prova su Android. Vibrazione provata nell’audit.
- Pixel 8: a vista splash e fogli, accesso Google, tre pulsanti ([App Android e tastiera](docs/android-tastiera.md)).
- `f7ff96d`: riga in fondo, camera, dialoghi.
- [Audit tecnico](docs/audit-tecnico.md): nessun rilievo aperto (R3 e S6 accettati). R5: da provare con due dispositivi. R6: resta Avanzata.
- Valutare un contatto email nell'informativa.
- [Misure su archivi grandi](docs/avvio-prestazioni.md#volumi-di-dati) e [storico operativo](docs/handoff-archive.md).

## Sul telefono (IT/EN)

- Backup JSON e CSV dal selettore file. Barra rapida: trascinamento.
- Abbonamenti: `paused` letto come annullato (le Rules lo ammettono ancora), "Riattiva" con scelta del giorno, "Annullati (n)" nascondibile, "Prodotti acquistati" con Indietro, nessuno sfondo animato dietro i pannelli.
- Fondi: frecce dei mesi nella scheda, "Aggiungi" e "Trasferisci" su una riga, azioni fisse nei dettagli, foto, impostazioni.
- Indietro (`window.nummoBack`): chiude lo strato in cima, poi cronologia della WebView, poi secondo piano.
- Tastiera con "Crea" fermo negli editor, editor prodotto, Filtri Uscite e note release. Misurare la batteria. [Backup di collaudo](docs/testing/README.md) (`volume` fuori da Git).

[Indice](docs/README.md)
