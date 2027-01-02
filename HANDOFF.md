# HANDOFF — Nummo

## Stato al 2/1/2027

- **Produzione** (`nummo-6b6e2`): Hosting `2e00d0c`, Rules `4340928` del 2/1. Rules da incollare negli altri progetti.
- Online (1/1), telefono: Fondi, "Tutte le transazioni", abbonamenti in Spese, esercente Condivise, backup v16.
- Online (2/1): "Fondo per il rimborso", riepilogo, logo del fondo, tipo di gruppo, pulsanti, "Dividi", tipo di fondo: Avanzata, telefono
- Telefono: Indietro in "Template", cerca categoria, anello, icone, "Modifica" gruppi, fondi; Elimina fondo; "Paga", rimborso
- Online (2/1), telefono: Analisi, fondi, "Dividi" tenendo premuto, liste. Da pubblicare: moto in Liste, "Cerca gruppo".
- **Android**: `android-v1.0.23` (62) del 29/12. Provare: Pixel.
- Online: [test Android](reports/qa/test-android-2026-12-27/report.md): corretto; sul Pixel resta M1 (notifica).
- **Worker push** `nummo-push`: `c0ce2fef` (`da4e462`) del 24/12, [possesso e avviso di budget](docs/notifiche-push.md#come-funziona), resta consegna reale.
- Online (27/12): [valuta](docs/funzionalita.md#valuta), fuso, [Viaggi](docs/funzionalita.md#viaggi), backup v15. Resta Avanzata, telefono.
- [Gruppi sincronizzati](docs/gruppi-sincronizzati.md): online. Home e avviso QR: iPhone.
- Online: [cambio pagina](reports/qa/prestazioni-2026-12-25.md) e Filtri, da valutare. Templates a griglia, nuovo template e suggerimenti nascondibili: telefono.
- Telefono: `CreateRow`, Esercenti e Categorie a griglia, `PaperReceipt`, `SnowPile` con Filtri e su desktop, `TipNote`, neve a grumi, `DeleteBox`, Nuova spesa, `TextField`.
- Da provare: Condivise, accesso, inviti, scorciatoie, fondo e "Dividi" nei gruppi sincronizzati, mesi a barre, invito animato, viaggio animato, neve in Analisi, "Periodo", linea in Frequenza, persone, totale ricerca, scheda del fondo, pannelli, nomi predefiniti.
- [Integrità](reports/qa/integrita-2026-12-27.md): arresto forzato
- Online: tour, firma, Elimina, Invio: telefono. Moto tour, Frequenze
- [Audit desktop](reports/qa/audit-desktop-linux-2026-12-25.md) e [tour](docs/interfaccia.md): restano Android e iPhone.
- Online, [AI](docs/funzionalita.md#scontrini) e storico: restano Avanzata, telefono, API reali e termini Gemini.
- Online: scansione in "Compila con AI", schede di Scansioni & AI, `DebtCard`, tastiera, calendario, dettatura fino a "Fine" (1.0.20). Telefono: voce, onda, permesso.

## Funzioni da ricollaudare

- Telefono 1.0.14-15: menu, scelte, fotocamera, icona.
- Fondo comune provato in emulatore, Rules `127d1d1`. Resta proprietario.
- Online: menu desktop, due colonne, pagine vuote.
- Windows 11: calendario, navigazione, Analisi.
- Telefono: ricerca scansioni, barra rapida, filtri, ricerca, totale e riga nuova di Liste, backup v13, categoria obbligatoria, prezzo in riga, easter egg, suggerimenti.
- Termini e Informativa: restano OAuth, email.

## Attività aperte

- Android: "Modifica esercente" con la tastiera, barra di scorrimento.
- Pixel 8: splash, fogli, accesso Google, tre pulsanti ([guida](docs/android-tastiera.md)).
- `f7ff96d`: riga in fondo, camera, dialoghi.
- [Sicurezza](docs/SECURITY_AUDIT.md): privacy online, check push locale, npm 5 moderate. [Audit](docs/audit-tecnico.md): R5 due dispositivi, R6 Avanzata.
- Impostazioni tra schede, chiave e campi AI, soglia: online. Telefono: blocco.
- [Archivi grandi](docs/avvio-prestazioni.md#volumi-di-dati) e [storico](docs/handoff-archive.md).

## Sul telefono (IT/EN)

- JSON e CSV dal selettore file. Barra rapida: trascinamento.
- Abbonamenti: `paused` letto come annullato (come nelle Rules), "Riattiva" con scelta giorno, "Annullati (n)" nascondibile, "Prodotti acquistati" con Indietro, sfondo fermo nei pannelli.
- Fondi: frecce dei mesi nella scheda, "Aggiungi" e "Trasferisci" in riga, azioni fisse nei dettagli, foto, impostazioni.
- Indietro (`window.nummoBack`): chiude lo strato in cima, poi cronologia WebView, poi secondo piano.
- Tastiera: "Crea" fermo, editor prodotto, Filtri Uscite e note release. Misurare la batteria. [Backup di collaudo](docs/testing/README.md) (`volume` fuori da Git).

[Indice](docs/README.md)
