# HANDOFF — Nummo

## Stato al 27 dicembre 2026

- **Produzione** (`nummo-6b6e2`): Hosting `1b57a8d` verificato online e Rules `bb6eba6` ("Cambia valuta" e "Ripristina Nummo" in Avanzata) del 27. Da provare. Le Rules vanno incollate negli altri progetti Firebase.
- **Android**: Latest `android-v1.0.22` (61) del 27 dicembre. Firma verificata, installata sul Pixel.
- **Online**: [test Android](reports/qa/test-android-2026-12-27/report.md): M1-M4, B1-B4 e B6 corretti; M2 e M4 ok sul Pixel. M1: resta una notifica vera. B5 accettato.
- **Worker push** `nummo-push`: versione `c0ce2fef` (`da4e462`) del 24 dicembre, [possesso e avviso di budget](docs/notifiche-push.md#come-funziona), resta la consegna reale.
- **Online** (27 dicembre): [valuta](docs/funzionalita.md#valuta), fuso, [Viaggi](docs/funzionalita.md#viaggi), backup v15. Resta Avanzata, telefono.
- **Pubblicate**: [spese condivise](docs/funzionalita.md#spese-condivise), fase 1, e interruttore "Pagina Fondi". Resta Avanzata, telefono. Fase 2 non approvata.
- **Online** (27): AI, ricerca, scansioni, Frequenza. Restano Avanzata e telefono.
- **Pubblicati**: [cambio pagina](reports/qa/prestazioni-2026-12-25.md) e Filtri più rapidi, resta la valutazione. Templates a griglia, nuovo template in uno schermo e suggerimenti nascondibili, resta il telefono.
- Resta il telefono: `AddCard`, arresto dello sfondo, Esercenti a tessere, Categorie a griglia, `PaperReceipt`, "Salva spesa" sopra la barra, `SnowPile` con Filtri e su desktop, `TipNote`, neve a grumi, `DeleteBox`, Nuova spesa, `TextField`, menu.
- Da provare: viaggio animato, neve in Analisi, "Periodo", linea in Frequenza, persone, totale ricerca, scheda del fondo, pannelli, nomi predefiniti, Fondi.
- **Online**: [integrità](reports/qa/integrita-2026-12-27.md). Resta arresto forzato
- **Online**: tour, firma: telefono.
- [Audit desktop](reports/qa/audit-desktop-linux-2026-12-25.md) e [tour](docs/interfaccia.md): restano Android e iPhone.
- **Online**, [AI](docs/funzionalita.md#scontrini) e storico: restano Avanzata, telefono, API reali e termini Gemini.
- **Online**: scansione in "Compila con AI", schede di Scansioni & AI, `DebtCard`, tastiera, calendario, dettatura fino a "Fine" (1.0.20). Resta il telefono: voce, onda, permesso.

## Funzioni da ricollaudare

- Telefono 1.0.14-15: menu, scelte e fotocamera animate, splash e icona.
- Preferenze: Fondo comune provato in emulatore con le Rules `127d1d1`. Resta il proprietario.
- Desktop: calendario, navigazione da 244 dp e grafici di Analisi. Resta Windows 11.
- Telefono: ricerca scansioni, barra rapida, filtri, liste, backup v13, categoria obbligatoria, prezzo in riga, easter egg, suggerimenti.
- Termini e Informativa: resta l’accesso OAuth.

## Attività aperte

- "Modifica esercente" sale con la tastiera: telefono.
- Barra di scorrimento e suoi scatti (1.0.9-1.0.15): nessuna prova su Android.
- Pixel 8: splash, fogli, accesso Google, tre pulsanti ([App Android e tastiera](docs/android-tastiera.md)).
- `f7ff96d`: riga in fondo, camera, dialoghi.
- [Sicurezza](docs/SECURITY_AUDIT.md): privacy online, check push locale, npm 0. [Audit](docs/audit-tecnico.md): R5 due dispositivi, R6 Avanzata.
- Contatto email nell'informativa.
- [Misure su archivi grandi](docs/avvio-prestazioni.md#volumi-di-dati) e [storico](docs/handoff-archive.md).

## Sul telefono (IT/EN)

- Backup JSON e CSV dal selettore file. Barra rapida: trascinamento.
- Abbonamenti: `paused` letto come annullato (le Rules lo ammettono ancora), "Riattiva" con scelta del giorno, "Annullati (n)" nascondibile, "Prodotti acquistati" con Indietro, nessuno sfondo animato dietro i pannelli.
- Fondi: frecce dei mesi nella scheda, "Aggiungi" e "Trasferisci" su una riga, azioni fisse nei dettagli, foto, impostazioni.
- Indietro (`window.nummoBack`): chiude lo strato in cima, poi cronologia della WebView, poi secondo piano.
- Tastiera con "Crea" fermo negli editor, editor prodotto, Filtri Uscite e note release. Misurare la batteria. [Backup di collaudo](docs/testing/README.md) (`volume` fuori da Git).

[Indice](docs/README.md)
