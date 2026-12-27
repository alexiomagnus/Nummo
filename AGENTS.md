# Nummo — istruzioni condivise

Nummo è un gestionale personale di spese. Il bundle è web (Expo/React Native Web, React, Paper e TypeScript strict); l'app Android è una WebView del sito pubblicato con un ponte nativo.

## Architettura e invarianti

- **Standard** usa IndexedDB senza account. **Avanzata** usa Firebase personale (BYOF), Google Auth e Firestore del proprietario. Ogni modalità ha un solo archivio autorevole. La cache dell'SDK serve la sincronizzazione. Il cambio di modalità seleziona l’archivio da aprire. Il trasferimento è un’azione separata in Avanzata e unisce i dati senza cancellazioni.
- `App.tsx` monta soltanto la radice della modalità scelta e inizializza Firebase solo in Avanzata. Il workspace remoto si rimonta al cambio UID. Navigazione e presentazione usano stato React e Context. Le pagine dipendono dal contratto `DataStore`.
- `src/domain/` contiene regole pure e validazione, `src/services/` gli adapter e le integrazioni, `src/features/` le pagine e gli hook, `src/components/` e `src/theme/` i controlli e i token condivisi. Ogni nuova operazione sui dati copre entrambi gli store e i rispettivi test.
- Validare dati e backup a runtime. Conservare chiavi persistenti, ID, lettori storici e migrazioni già pubblicate. Aggiornare insieme decoder, policy, test e le due copie delle Rules (`firestore.rules` e `public/firestore.rules`). Una sola valuta per archivio (`src/domain/currency.ts`, assente = EUR), importi interi in centesimi per ogni valuta, anche senza decimali. Date civili nel fuso del dispositivo, timestamp server UTC.
- Una creazione usa un UUID stabile. Nessuna scrittura di spese durante render o effect. Confermare una scrittura solo a transazione IndexedDB completata o a conferma server. Una nuova spesa in coda è esplicitamente in attesa. Usare la revisione osservata per modifiche ed eliminazioni concorrenti.
- Backup JSON manuale ed esplicito. Import con preflight prima delle scritture, unione senza sovrascritture, sostituzione con conferma. Conservare originali e copie di recupero. Archivi invalidi devono dare errore visibile.
- Una sola navigazione adattiva, con Uscite, Analisi, Fondi, Liste (disattivabile) e Nuova spesa come azione primaria. Le pagine del menu account restano fuori dalle destinazioni. Riusare componenti, token, overlay, focus e feedback condivisi. Rispettare il movimento ridotto e i percorsi touch, tastiera fisica e Indietro.
- Codice in inglese, documentazione in italiano tranne `README.md` (solo inglese), UI in italiano e inglese anche prima dell'accesso. Usare `useI18n().t` e `src/i18n/en.ts`, inclusi errori, guida ed etichette accessibili. Tradurre al confine UI e usare i formatter del contesto. Conservare bozze, nomi e descrizioni utente, ID e formati persistiti. Le nuove categorie predefinite usano la lingua corrente.
- Aggiornare `src/features/session/Guide.tsx` quando cambiano le funzioni presentate, e `src/features/legal/LegalDocument.tsx` (testo e `legalUpdated`) quando cambia quali dati tratta l'app o con chi. Usare parole dell'interfaccia, frasi brevi e descrizioni del comportamento disponibile. Presentare Avanzata come archivio personale riservato al proprietario.
- Verificare periodicamente nelle fonti ufficiali dei provider AI le nuove uscite, i ritiri, la compatibilità con testo, immagini e PDF, i costi e le condizioni sui dati. Quando conviene, aggiornare il breve elenco e il modello consigliato per ciascun provider in `src/domain/receiptAi.ts`, gli adapter, i test e la [guida](docs/funzionalita.md#scontrini). Preservare le scelte salvate e i consensi per destinazione.

## Vincoli operativi

- Nessun commit, push, deploy, intervento su dati cloud reali, cancellazione di dati, modifica a credenziali o fatturazione senza autorizzazione. Tenere fuori da Git e dai log segreti, archivi personali e configurazioni locali. Preservare i file personali legacy.
- Niente dipendenze o servizi aggiuntivi, `npm audit fix --force`, SQLite, Google Drive come integrazione, Sheets, Cloud Functions o Google Pay senza richiesta. Eccezione già concordata: `node:sqlite` solo nel servizio push locale (`push-service/`, vedi `docs/notifiche-push.md`). Limitare l'intervento alla fase concordata.
- Demo, hybrid e cloud sono distinti. Selezionare il backend dagli script, mantenere backend ed endpoint emulatori fuori dai file dotenv. Specificare il progetto quando si usa la CLI Firebase. Hosting e Rules richiedono autorizzazioni separate.
- Web Push e notifiche locali Android sono opzionali e partono con consenso. Lo sblocco locale protegge l'accesso dall'interfaccia. Per sicurezza, privacy, compatibilità e limiti leggere le guide pertinenti prima di intervenire.

## Strumenti e verifiche

| Comando | Uso |
| --- | --- |
| `npm ci` | Installazione da lockfile. Versione Node in `package.json`, Java per gli emulatori. |
| `npm run check` | Typecheck, test Node e build demo. Prima di chiudere una modifica funzionale. |
| `npm run test:emulator` | SDK e Rules demo. Aggiungerlo per modifiche ad accesso dati o Rules. |
| `npm run test:integrity`, `npm run test:stress` | IndexedDB reale in Chromium e grandi volumi. Per modifiche a salvataggio o backup ([guida](docs/test-integrita.md)). |
| `npm run test:hybrid` | Ciclo di vita del runner con Firestore emulato ed Expo simulato. |
| `npm run dev` | Hybrid con Google reale e Firestore locale. Leggere la guida Firebase per preflight e porte. |
| `npm run emulators`, `npm run emulators:seed`, `npm run dev:demo` | Demo isolata, solo loopback. |
| `npm run build:cloud`, `npm run preview:cloud` | Export e anteprima locale con configurazione cloud. Usare demo per prove con scritture. |
| `node scripts/check-docs.mjs` | Verifica dei limiti di AGENTS e HANDOFF. |

I test puri usano strip-types con import `.ts`; evitare enum e parameter properties nei moduli caricati direttamente. Distinguere test locali, emulazione, prova fisica e pubblicazione. Per modifiche UI verificare entrambe le lingue e le larghezze pertinenti.

## Lettura selettiva

Leggere [HANDOFF.md](HANDOFF.md) per riprendere una fase o accertare stato, pubblicazione e verifiche. Aprire soltanto le sezioni delle guide pertinenti alla richiesta.

| Argomento | Documento |
| --- | --- |
| Archivi, sincronizzazione, compatibilità e sicurezza | [Architettura](docs/architecture.md) |
| Spese, abbonamenti, fondi, liste, categorie, scontrini e Analisi | [Regole funzionali](docs/funzionalita.md) |
| Shell, campi, overlay, tastiera, tema e localizzazione | [Interfaccia](docs/interfaccia.md) |
| Configurazione, hybrid, emulatori e Hosting | [Firebase personale](docs/firebase-personale.md) |
| Notifiche, Android, prestazioni e fixture | [Indice della documentazione](docs/README.md) |

Prima di modifiche funzionali leggere integralmente [recap.md](recap.md), la specifica originale v0.4. Le scelte BYOF e le decisioni successive hanno precedenza sulle parti storiche. Consultare `TODO.md` solo su richiesta. Usare codice e test per il comportamento effettivo e registrazioni esplicite per attestare verifiche e pubblicazione.

## Manutenzione della documentazione

- `AGENTS.md` contiene le regole stabili condivise da Codex e Claude Code, entro 12 KiB e 150 righe. `CLAUDE.md` importa soltanto questo file. Usare link normali per le guide così il loro caricamento resta su richiesta.
- `HANDOFF.md` contiene stato operativo, attività aperte, verifiche e prossimi passi, entro 4 KiB e 50 righe. Aggiornarlo a fine fase o prima del passaggio di contesto.
- Aggiornare per sostituzione. Rimuovere duplicati, istruzioni superate e problemi risolti. Evitare sezioni cronologiche nei documenti correnti. Conservare motivazioni e rischi di regressione nella guida tematica e le tappe storiche negli archivi o in Git.
- Prima di terminare controllare attualità, coerenza, riferimenti e dimensioni dei documenti modificati. Per un intervento solo documentale verificare i documenti e il diff.
