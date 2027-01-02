# HANDOFF — Nummo

## Stato al 2 gennaio 2027

- **Produzione** (`nummo-6b6e2`): Hosting `df5c62c` del 2/1, Rules `b13ae3e` del 1/1. Rules da incollare negli altri progetti.
- **Online** (1/1), da provare sul telefono: Fondi, ricerca e modifica in "Tutte le transazioni", abbonamenti in Spese, esercente Condivise, backup v16.
- **Online** (2/1): "Fondo per il rimborso", riepilogo
- **Android**: Latest `android-v1.0.23` (62) del 29/12. Da provare sul Pixel.
- **Online**: [test Android](reports/qa/test-android-2026-12-27/report.md): M1-M4, B1-B4 e B6 corretti; M2 e M4 ok sul Pixel. M1: resta una notifica vera.
- **Worker push** `nummo-push`: versione `c0ce2fef` (`da4e462`) del 24/12, [possesso e avviso di budget](docs/notifiche-push.md#come-funziona), resta la consegna reale.
- **Online** (27 dicembre): [valuta](docs/funzionalita.md#valuta), fuso, [Viaggi](docs/funzionalita.md#viaggi), backup v15. Resta Avanzata, telefono.
- [Gruppi sincronizzati](docs/gruppi-sincronizzati.md): online. Home e avviso QR: iPhone.
- **Online**: [cambio pagina](reports/qa/prestazioni-2026-12-25.md) e Filtri più rapidi, resta la valutazione. Templates a griglia, nuovo template e suggerimenti nascondibili: telefono.
- Telefono: `AddCard`, sfondo fermo, Esercenti a tessere, Categorie a griglia, `PaperReceipt`, `SnowPile` con Filtri e su desktop, `TipNote`, neve a grumi, `DeleteBox`, Nuova spesa, `TextField`, menu.
- Da provare: Condivise, accesso, inviti, scorciatoie, fondo e "Dividi" nei gruppi sincronizzati, mesi a barre, invito animato, viaggio animato, neve in Analisi, "Periodo", linea in Frequenza, persone, totale ricerca, scheda del fondo, pannelli, nomi predefiniti.
- [Integrità](reports/qa/integrita-2026-12-27.md): arresto forzato
- **Online**: tour, firma, Elimina, Invio: telefono
- [Audit desktop](reports/qa/audit-desktop-linux-2026-12-25.md) e [tour](docs/interfaccia.md): restano Android e iPhone.
- **Online**, [AI](docs/funzionalita.md#scontrini) e storico: restano Avanzata, telefono, API reali e termini Gemini.
- **Online**: scansione in "Compila con AI", schede di Scansioni & AI, `DebtCard`, tastiera, calendario, dettatura fino a "Fine" (1.0.20). Telefono: voce, onda, permesso.

## Funzioni da ricollaudare

- Telefono 1.0.14-15: menu, scelte, fotocamera, icona.
- Fondo comune provato in emulatore con le Rules `127d1d1`. Resta il proprietario.
- **Online**: menu desktop, Nuova spesa a due colonne, pagine vuote.
- Desktop: calendario, navigazione da 244 dp e grafici di Analisi. Resta Windows 11.
- Telefono: ricerca scansioni, barra rapida, filtri, ricerca, totale e riga nuova di Liste, backup v13, categoria obbligatoria, prezzo in riga, easter egg, suggerimenti.
- Termini e Informativa: resta l’accesso OAuth, email.

## Attività aperte

- "Modifica esercente" sale con la tastiera: telefono.
- Barra di scorrimento: Android.
- Pixel 8: splash, fogli, accesso Google, tre pulsanti ([guida](docs/android-tastiera.md)).
- `f7ff96d`: riga in fondo, camera, dialoghi.
- [Sicurezza](docs/SECURITY_AUDIT.md): privacy online, check push locale, npm 5 moderate. [Audit](docs/audit-tecnico.md): R5 due dispositivi, R6 Avanzata.
- Impostazioni tra schede, chiave AI, campi AI, soglia: online. Telefono: blocco.
- [Archivi grandi](docs/avvio-prestazioni.md#volumi-di-dati) e [storico](docs/handoff-archive.md).

## Sul telefono (IT/EN)

- Backup JSON e CSV dal selettore file. Barra rapida: trascinamento.
- Abbonamenti: `paused` letto come annullato (le Rules lo ammettono ancora), "Riattiva" con scelta del giorno, "Annullati (n)" nascondibile, "Prodotti acquistati" con Indietro, nessuno sfondo animato dietro i pannelli.
- Fondi: frecce dei mesi nella scheda, "Aggiungi" e "Trasferisci" su una riga, azioni fisse nei dettagli, foto, impostazioni.
- Indietro (`window.nummoBack`): chiude lo strato in cima, poi cronologia della WebView, poi secondo piano.
- Tastiera con "Crea" fermo negli editor, editor prodotto, Filtri Uscite e note release. Misurare la batteria. [Backup di collaudo](docs/testing/README.md) (`volume` fuori da Git).

[Indice](docs/README.md)
