# TODO — Nummo

Idee e lavori concordati con l'utente, non ancora implementati. Lo stato del lavoro fatto è in `HANDOFF.md`;
ogni voce si implementa solo su richiesta, una alla volta.

## Da fare

### Un unico Firebase per tutti gli utenti — soluzione "c" (proposta il 15 novembre 2026)

- Oggi l'Avanzata è BYOF: il sito pubblicato non contiene un progetto Firebase e ognuno collega il proprio. Con la soluzione
  "c" chiunque accederebbe con Google e avrebbe il proprio spazio in un unico progetto, da reinserire nella build.
- Tecnicamente piccola: i dati sono già in `users/{uid}`; le Rules passerebbero da "solo l'UID in `config/owner`" a
  "ognuno solo il proprio `uid`" (ripensare `config/owner`, nomi categoria, budget, test emulatori).
- Prima della scelta tecnica, decisioni di prodotto: si diventa responsabili dei dati altrui (privacy/GDPR,
  informativa, cancellazione account ed esportazione), quote e costi Firebase con molti utenti, abusi e limiti,
  registrazioni aperte o su invito (oggi la Guida non deve presentare l'app come aperta a registrazioni), rapporto con
  la scelta BYOF ([migrazione](docs/migrazione-byof.md), [architettura](docs/architecture.md)) da aggiornare.
- Pubblicazione delle Rules sempre separata e autorizzata.

### Notifica di sistema per le richieste di accesso ai gruppi sincronizzati (29 dicembre 2026)

- Oggi chi ospita vede il numero delle richieste solo dentro l'app, in Uscite → Condivise. Ad app chiusa non arriva nulla.
- L'evento nasce sul dispositivo di chi chiede, mentre il servizio push conosce solo i promemoria programmati dal dispositivo
  che li riceve. Da decidere come avvisare chi ospita senza esporre il suo endpoint e senza permettere abusi.
- L'app Android usa solo notifiche locali: ad app chiusa serve una soluzione a parte.
- Da aggiornare insieme: Worker prima del client, informativa, pagina Notifiche e [guida](docs/notifiche-push.md).

## Valutati, non pianificati

- **Collegamento diretto alla banca (open banking PSD2):** richiede un aggregatore autorizzato, un backend per le chiavi,
  rinnovo del consenso periodico, gestione dei duplicati e della privacy. Complessità alta per un uso personale.
- **Importazione dell'estratto conto (OFX/CAMT):** il CSV di Nummo si importa dal 27 novembre 2026 (`domain/csvImport.ts`, solo spese
  singole); i formati bancari OFX/CAMT, con anteprima e controllo dei duplicati, restano da decidere esplicitamente.
