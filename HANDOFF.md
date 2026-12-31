# HANDOFF — Nummo

## Stato al 31 dicembre 2026

- **Produzione** (`nummo-6b6e2`): Hosting `92b1646` del 31 e Rules `4fa81f8` del 29, verificati online. Rules da incollare negli altri progetti Firebase.
- **Android**: Latest `android-v1.0.23` (62) del 29 dicembre. Da provare sul Pixel.
- **Online**: [test Android](reports/qa/test-android-2026-12-27/report.md): M1-M4, B1-B4 e B6 corretti; M2 e M4 ok sul Pixel. M1: resta una notifica vera. B5 accettato.
- **Worker push** `nummo-push`: versione `c0ce2fef` (`da4e462`) del 24 dicembre, [possesso e avviso di budget](docs/notifiche-push.md#come-funziona), resta la consegna reale.
- **Online** (27 dicembre): [valuta](docs/funzionalita.md#valuta), fuso, [Viaggi](docs/funzionalita.md#viaggi), backup v15. Resta Avanzata, telefono.
- Online gruppi personali e "Pagina Fondi". [Gruppi sincronizzati](docs/gruppi-sincronizzati.md): online. Accesso da Home e avviso QR da provare su iPhone.
- **Online** (27): AI, ricerca, scansioni, Frequenza.
- **Pubblicati**: [cambio pagina](reports/qa/prestazioni-2026-12-25.md) e Filtri più rapidi, resta la valutazione. Templates a griglia, nuovo template in uno schermo e suggerimenti nascondibili, resta il telefono.
- Resta il telefono: `AddCard`, arresto dello sfondo, Esercenti a tessere, Categorie a griglia, `PaperReceipt`, `SnowPile` con Filtri e su desktop, `TipNote`, neve a grumi, `DeleteBox`, Nuova spesa, `TextField`, menu.
- Da provare: viaggio animato, neve in Analisi, "Periodo", linea in Frequenza, persone, totale ricerca, scheda del fondo, pannelli, nomi predefiniti, Fondi.
- [Integrità](reports/qa/integrita-2026-12-27.md): arresto forzato
- **Online**: tour, firma, Elimina, Invio: telefono
- [Audit desktop](reports/qa/audit-desktop-linux-2026-12-25.md) e [tour](docs/interfaccia.md): restano Android e iPhone.
- **Online**, [AI](docs/funzionalita.md#scontrini) e storico: restano Avanzata, telefono, API reali e termini Gemini.
- **Online**: scansione in "Compila con AI", schede di Scansioni & AI, `DebtCard`, tastiera, calendario, dettatura fino a "Fine" (1.0.20). Resta il telefono: voce, onda, permesso.

## Funzioni da ricollaudare

- Telefono 1.0.14-15: menu, scelte e fotocamera animate, splash e icona.
- Preferenze: Fondo comune provato in emulatore con le Rules `127d1d1`. Resta il proprietario.
- **Online**: Nuova spesa laterale: resta Avanzata, tour.
- Desktop: calendario, navigazione da 244 dp e grafici di Analisi. Resta Windows 11.
- Telefono: ricerca scansioni, barra rapida, filtri, ricerca, totale e riga nuova di Liste, backup v13, categoria obbligatoria, prezzo in riga, easter egg, suggerimenti.
- Termini e Informativa: resta l’accesso OAuth.

## Attività aperte

- "Modifica esercente" sale con la tastiera: telefono.
- Barra di scorrimento e suoi scatti (1.0.9-1.0.15): nessuna prova su Android.
- Pixel 8: splash, fogli, accesso Google, tre pulsanti ([App Android e tastiera](docs/android-tastiera.md)).
- `f7ff96d`: riga in fondo, camera, dialoghi.
- [Sicurezza](docs/SECURITY_AUDIT.md): privacy online, check push locale, npm 5 moderate. [Audit](docs/audit-tecnico.md): R5 due dispositivi, R6 Avanzata.
- Email informativa
- Impostazioni tra schede e chiave AI: locali. Telefono: blocco.
- [Misure su archivi grandi](docs/avvio-prestazioni.md#volumi-di-dati) e [storico](docs/handoff-archive.md).

## Sul telefono (IT/EN)

- Backup JSON e CSV dal selettore file. Barra rapida: trascinamento.
- Abbonamenti: `paused` letto come annullato (le Rules lo ammettono ancora), "Riattiva" con scelta del giorno, "Annullati (n)" nascondibile, "Prodotti acquistati" con Indietro, nessuno sfondo animato dietro i pannelli.
- Fondi: frecce dei mesi nella scheda, "Aggiungi" e "Trasferisci" su una riga, azioni fisse nei dettagli, foto, impostazioni.
- Indietro (`window.nummoBack`): chiude lo strato in cima, poi cronologia della WebView, poi secondo piano.
- Tastiera con "Crea" fermo negli editor, editor prodotto, Filtri Uscite e note release. Misurare la batteria. [Backup di collaudo](docs/testing/README.md) (`volume` fuori da Git).

[Indice](docs/README.md)
