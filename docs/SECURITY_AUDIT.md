# Nummo — Audit di sicurezza

27 dicembre 2026 · commit `4f1e153` · versione web 1.0.22 · Node 26.15.1

**Prima della pubblicazione** — Verificare che la release includa le correzioni locali elencate sotto. Se si pubblica il servizio push, controllare il limite di scrittura e la cancellazione delle sottoscrizioni sul Worker di destinazione. Nessuna compromissione dimostrata.

## Stato delle correzioni locali rispetto al commit esaminato

- **P01** — Informativa, guida e avviso sul download JSON aggiornati in italiano e inglese. La data dell’informativa era già quella della revisione. Formato v15 invariato.
- **P04** — Informativa corretta per la revoca offline. Restano da verificare la cancellazione remota e l’avviso dopo reset.
- **A01** — Aggiunto il controllo locale di limite e cron in `scripts/check-push-config.py`, integrato nel comando di pubblicazione documentato. File locale ed esempio conformi. Prove negative con binding o cron assente e limite eccessivo superate. Nessuna verifica sul Worker pubblicato.
- **D01 risolto localmente** — Firebase CLI 16.0.1 e node-gyp 13.2.0 tramite re2 risolvono entrambi tar 8.2.2 senza override. La serie 7 si fermava a 7.5.24. La [CLI 16](https://github.com/firebase/firebase-tools/releases/tag/v16.0.0) richiede Java 25 o successivo per gli emulatori. Installato OpenJDK 25.0.5.1 headless nel profilo utente con SHA-256 verificato rispetto a pacman. Gli script selezionano il runtime dedicato senza cambiare Java 21 di sistema.
- **D02 risolto localmente** — Zero segnalazioni con `npm audit` e `npm audit --omit=dev`. In `package.json` gli override limitano la sostituzione a `minimatch@11.0.28` per `@expo/fingerprint` e `glob@14.0.9` per `archiver-utils` ed `exegesis`. Le versioni superano gli intervalli dichiarati da questi tre pacchetti. Al loro aggiornamento provare a rimuovere i rispettivi override e ripetere gli audit e i controlli di compatibilità.
- **Compatibilità D02** — In copia isolata con `npm ci --ignore-scripts` e binario re2 già compilato localmente per la stessa versione, verificati pattern di inclusione ed esclusione, caricamento dei controller e generazione dell’impronta Expo Android. Export cloud locale identico byte per byte a quello precedente agli override. Superati anche 12 test Chromium, incluso il caso da 100.000 spese sintetiche eseguito separatamente, e 5 prove di carico.
- **Verifiche** — `npm run check` superato con 888 test e build demo. Con CLI 16 e runtime dedicato sono passati 56 test Auth/Firestore demo su porte isolate e 11 del runner hybrid. Build cloud locale riuscita anche in una copia con `npm ci --offline --ignore-scripts`. Nel workspace re2 è stato compilato da sorgente con gli header Node di sistema. In Chromium locale verificati i nuovi testi di guida e informativa e la larghezza della pagina a 320 e 1280 px in IT/EN. Nessuna pubblicazione.

Le sezioni seguenti documentano il checkout originale e i relativi riferimenti di riga.

## Metodo e perimetro

Inventario dei 709 file versionati, analisi automatica dei sorgenti e lettura mirata dei confini di fiducia, inclusi test, configurazioni, documentazione, client Android e servizio push. Le prove sono state condotte su archivi sintetici, in prevalenza in una copia temporanea di HEAD con le dipendenze installate. Nessun deploy, accesso a dati personali, modifica applicativa, prova di intrusione o richiesta di inferenza. Il registro npm e la documentazione pubblica sono stati consultati per gli avvisi e i riferimenti. Nessun audit riga per riga dei file generati, delle dipendenze o dei binari.

Riferimenti di classificazione e verifica

- [OWASP Top 10 2025](https://owasp.org/Top10/2025/) — A01/A07 accesso e sessione, A02 configurazione, A03 dipendenze, A05 injection, A06 progettazione, A08 integrità, A09/A10 log ed errori.
- [ASVS 5.0.0](https://owasp.org/www-project-application-security-verification-standard/) — controlli selezionati V1–V5 su input, browser, API e file, V6–V8 su identità e permessi, V13–V16 su configurazione, dati, architettura ed errori. Nessuna attestazione di livello ASVS.
- [OWASP API Security Top 10 2023](https://owasp.org/API-Security/editions/2023/en/0x11-t10/) — API1/2/3/5 per oggetti, identità, campi e funzioni, API4/6 per consumi e automazione, API7/8/9/10 per destinazioni, configurazione, inventario e risposte esterne.

**Lettura dei risultati.** Confermata indica una proprietà osservata nel codice, in una prova o nel lockfile. Potenziale indica che serve una condizione ulteriore per produrre il danno. Da verificare richiede evidenza esterna al checkout. La gravità considera il contesto di Nummo. Gli avvisi npm sono riportati anche con la gravità del registro. Stime per una persona, test inclusi, senza tempi di rilascio o attesa dei fornitori.

### Confini di fiducia

| Percorso | Dati e controllo effettivo |
|---|---|
| Standard | `App.tsx:191-205,226-257`, `src/services/localDatabase.ts:71-103`. Il profilo browser contiene l’archivio IndexedDB. Nessun account separa persone che condividono quel profilo. Il blocco è locale. |
| Avanzata | `src/services/customFirebase.ts:12-45,64`, `firebase.ts:29-33` nella stessa directory. Configurazione personale, sessione Google gestita dall’SDK, Firestore del proprietario. Chi amministra il progetto controlla dati, IAM e Rules. Il sito che distribuisce il codice resta fidato in entrambe le modalità. |
| AI, valuta e aggiornamenti | Il browser contatta direttamente il provider selezionato. Frankfurter riceve la coppia di valute e dati di connessione. GitHub serve l’elenco delle release Android. Le due ultime richieste omettono cookie e referrer (`src/services/exchangeRate.ts:5-14`, `src/services/appUpdate.ts:11-20`). La dettatura può usare il servizio vocale del dispositivo. |
| Push | Worker Cloudflare con D1 e cron oppure servizio locale con SQLite su loopback. Endpoint, materiale della sottoscrizione, lingua e programmazione sono dati riservati. Il promemoria budget include mese e numero di fondi oltre soglia. Nessun token Google necessario, anche Standard può iscriversi. |
| Android | WebView del sito configurato, ponte Kotlin e aggiornamento APK separato. Il controllo di firma dell’APK non autentica le future versioni del JavaScript servito da Hosting. |

### Prove ripetibili

| Verifica | Esito e confine |
|---|---|
| `npm run typecheck`, `npm test` | TypeScript superato. 885 passati, 0 falliti, 2 saltati perché la copia Git manca della fixture volume. Eseguiti a parte con `TZ=Europe/Rome node --test --test-isolation=none tests/fundsVolume.test.ts` sulla fixture fittizia locale descritta in `docs/testing/README.md:338-343`. Entrambi passati. |
| `TZ=Europe/Rome node --test --test-isolation=none tests/audit/domain.test.ts` | 7 passati e 1 TODO con asserzione fallita attesa, I02. Il comando ordinario non include questa sottocartella. |
| Equivalente a `npm run test:emulator` | 47 test SDK/Rules e 9 di integrità passati. Porta 8180 occupata, quindi istanza separata `demo-nummo` con seed demo, Auth 29099 e Firestore 28180 su loopback, configurazione temporanea, stesse Rules. Eseguiti `tests/emulator/firestore.e2e.ts` e `integrity.e2e.ts`. I rifiuti previsti sono asserzioni di test. Le due copie delle Rules coincidono byte per byte. |
| `npm run build:demo`, `NUMMO_INTEGRITY_VOLUME=100000 npm run test:integrity` | 12/12 in Chromium con profili temporanei. Coperti doppio invio, quota, chiusura del processo, migrazioni, due schede, ripristino atomico locale e dati illeggibili. A 100.000 spese riapertura equivalente, modifica ed esportazione ripristinabile. |
| `npm run test:stress` | Esito 0 per il file di test con taglie predefinite da 100 a 100.000. Store in memoria, confronto con risultati indipendenti, JSON, CSV e unione. Nessuna misura su telefono. |
| `npm run build:cloud` e secondo export Expo con `--source-maps` | Build locale con ambiente ripulito, senza progetto o push personalizzato. Controllo del bundle passato. Entrambi gli script inline di index e offline corrispondono agli hash CSP. Due mappe, 834 riferimenti a sorgenti inclusi quelli nelle sezioni. `sw.js` coincide con il sorgente pubblico. Mappe separate dalla build ordinaria. |
| Analisi statica | Visita AST TypeScript di 372 file JS/TS/TSX tra radice applicativa, src, public, scripts e push-service. Nessun identificatore diretto innerHTML, outerHTML, insertAdjacentHTML, dangerouslySetInnerHTML, eval, Function o srcdoc. Console solo in strumenti e servizio locale/generatore. Ricerca per pattern di chiavi private PEM, chiavi Google e alcuni token GitHub/AI senza riscontri nei sorgenti esaminati e JS cloud. Nessuna garanzia su alias, codice nativo, storico o altri formati. Semgrep, Gitleaks, OSV-Scanner e Trivy assenti. |
| Dipendenze | `npm audit --ignore-scripts` completo e `--omit=dev`, `npm outdated`, `npm ls --all --offline`, confronto manifest/lock e mappe. Niente installazioni o correzioni automatiche. |

## Rilievi

### P01 · L’informativa esclude dal backup gli scontrini che il JSON contiene

**Medium · confermata · 0,5–1 giorno.** `src/features/legal/LegalDocument.tsx:39`, `src/i18n/en.ts:1278`, `src/domain/quickAi.ts:190-212`, `src/services/localStore.ts:324,665-669`, `src/services/firestoreStore.ts:374,761-768`, `src/domain/backup.ts:49,92-105`, `src/features/backup/BackupActions.tsx:107-115`.

Con una scansione salvata insieme alla spesa, il backup v15 può contenere esercente, data, totale, prodotti, sconto, provider e data di creazione. Entrambe le lingue indicano che i dati degli acquisti scansionati restano fuori dai backup. Chi copia il JSON in un percorso condiviso può così divulgare il dettaglio degli acquisti. L’esportazione è manuale. Nessuna condivisione automatica osservata.

**Prova.** `tests/scannedReceipt.test.ts:39-52` verifica la presenza della ricevuta collegata, la sua rilettura e l’esclusione di quella orfana. Superati anche `tests/localStore.test.ts:877` e `tests/emulator/firestore.e2e.ts:1230-1241`. I file originali e lo storico delle chat sono distinti dai record delle ricevute.

**Intervento e regressione.** Conservare il formato compatibile. Correggere informativa, data di aggiornamento e traduzione, specificando i campi inclusi anche nelle copie di recupero. Avvisare prima del download che il JSON è leggibile. Verificare in IT/EN un archivio con chat, scansione, spesa condivisa e spesa normale, confrontando testo mostrato e campi del JSON di entrambi gli store.

### D01 · Avvisi High su tar nella catena della CLI Firebase

**High · confermata per la dipendenza · 0,5–2 giorni.** `package.json:49`, `package-lock.json:8219,12519,13832`. [Avviso sul confinamento in estrazione](https://github.com/advisories/GHSA-mhqm-9wj8-w7r4) e [avviso sull’estrazione sincrona](https://github.com/advisories/GHSA-25mm-r35j-6hgm).

`npm ls` risolve `firebase-tools@15.40.0 → tar@7.5.24`, condiviso anche da node-gyp tramite re2. Il registro segnala problemi di estrazione, inclusi possibili effetti su file fuori dalla destinazione e blocchi dell’operazione. Occorre che uno strumento elabori un archivio non fidato nel percorso interessato. L’impatto riguarda i privilegi dell’ambiente di sviluppo o build. Non è stato dimostrato che i comandi usati da Nummo raggiungano quei percorsi. Nessuna presenza nelle mappe web o nell’import JSON/CSV.

**Intervento e regressione.** Il registro indica una correzione disponibile. Aggiornare in un ramo isolato alla versione compatibile coperta dagli avvisi risolti, esaminare il diff del lock e rieseguire installazione pulita, audit, emulatori e build. Separare le credenziali di pubblicazione dal job di installazione. Verificare che entrambe le catene risolvano la versione corretta.

### D02 · Avvisi moderati negli strumenti Expo e Firebase

**Medium · confermata per le versioni · 1–3 giorni.** `package-lock.json:1432,4767,7576,8843,8901,11211,14413`.

Con `--omit=dev` rimangono tre segnalazioni correlate. Expo 58.1.5 usa @expo/fingerprint 0.22.0, che dipende da minimatch 10.2.6. I due [avvisi di consumo risorse](https://github.com/advisories/GHSA-g3hv-75wg-m249) e [corrispondenza dei pattern](https://github.com/advisories/GHSA-c859-jr93-m5j4) riguardano minimatch. Con gli strumenti di sviluppo, oltre a tar, si aggiungono minimatch 9.0.9, [glob 10.5.0](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4), [OpenTelemetry core 1.30.1](https://github.com/advisories/GHSA-8988-4f7v-96qf) e [uuid 9.0.1](https://github.com/advisories/GHSA-w5hq-g745-h8pq). I rischi dipendono dall’elaborazione di pattern, metadati di tracciamento o buffer nei rispettivi strumenti. Possibili rallentamenti, errori di selezione file o trattamento errato dei buffer.

**Prova e portata.** 16 pacchetti segnalati in totale, 1 High e 15 Moderate, zero Critical. Comprendono dipendenti indiretti. Nelle mappe compare Expo, con zero percorsi per fingerprint e per i cinque moduli con avvisi propri, incluso tar. Il conteggio di produzione npm non dimostra l’esposizione della PWA.

**Intervento e regressione.** Aggiornare separatamente toolchain Expo e Firebase. Valutare la major CLI 16 con JDK 25 prima della migrazione, dato l’avviso della CLI attuale. Verificare audit completo e ridotto, inventario dei moduli nelle mappe, test Auth e riproducibilità degli export. Evitare override incompatibili.

### P02 · Le chiavi AI ricordate restano disponibili nel profilo dopo l’uscita

**Medium · confermata · 1–2 giorni.** `src/domain/receiptAi.ts:25-27,51,77-80`, `src/features/receipts/aiSettings.ts:28-37,50-69`, `src/features/session/useSession.ts:25,53`.

La memorizzazione è facoltativa. Se scelta, localStorage conserva la chiave per destinazione. Al cambio UID o logout, clearSessionAiKeys ricostruisce lo stato dalle chiavi ricordate. Un altro utilizzatore dello stesso profilo sbloccato può quindi avere a disposizione le credenziali del provider e consumarne la quota. Nessuna lettura di chiavi reali. Il confine è il profilo, indipendentemente dalle Rules. Si veda la [guida OWASP sullo storage web](https://cheatsheetseries.owasp.org/cheatsheets/HTML5_Security_Cheat_Sheet.html).

**Intervento e regressione.** Esplicitare durata e ambito al momento del ricordo, offrire “Esci e dimentica le chiavi” e propagare la rimozione alle altre schede. Provare due UID e Standard nello stesso profilo, chiavi temporanee e ricordate, revoca e indisponibilità dello storage. Usare un trasporto simulato per verificare l’assenza di chiamate con la vecchia chiave dopo la rimozione.

### P03 · La pulizia della cache Firestore può restare incompleta

**Medium · potenziale · 2–3 giorni.** `src/services/firebase.ts:29-33,80-105`, `src/features/session/useSession.ts:47-53`, `docs/architecture.md:7,15`.

La cache predefinita è in memoria. Se il distributore abilita la persistenza e un’altra scheda trattiene il database, la terminazione e la cancellazione dopo il logout possono fallire o superare cinque secondi. Il codice registra un avviso. Possono restare dati finanziari sul dispositivo. I test di logout SDK negano la lettura server, senza dimostrare la cancellazione fisica. [Persistenza offline Firestore](https://firebase.google.com/docs/firestore/manage-data/enable-offline).

**Intervento e regressione.** Mantenere la memoria sui dispositivi condivisi, coordinare la chiusura tra schede, offrire un nuovo tentativo dopo la chiusura degli altri client. Testare con due schede, persistenza attiva, altro UID e riavvio offline. Distinguere il timeout prima del logout per scritture pendenti dal timeout successivo per pulizia. Non eliminare una coda non confermata.

### P04 · La revoca push locale può precedere la cancellazione remota

**Low · potenziale · 1–2 giorni.** `src/services/pushNotifications.ts:77-81,141-148`, `src/features/notifications/usePushNotifications.ts:102-106`, `src/features/backup/DeviceReset.tsx:20-24`, `src/features/legal/LegalDocument.tsx:38`, `push-service/service.ts:31,238-264`, `push-service/worker.ts:35-41`.

Se DELETE fallisce, il browser tenta comunque unsubscribe. La pagina notifiche segnala l’errore, mentre il reset attende al massimo tre secondi e assorbe gli esiti. La cancellazione immediata dichiarata non è garantita. Endpoint e metadati possono restare fino al riscontro di sottoscrizione scaduta o alla pulizia dopo 120 giorni di inattività, subordinata al cron. I test locali di scadenza e revoca in `tests/pushService.test.ts:83-114` non verificano il cron pubblicato.

**Intervento e regressione.** Distinguere disattivazione locale e revoca confermata anche dopo reset, chiarire i termini nell’informativa e controllare il cron con metriche aggregate. Simulare rete assente, timeout, risposta negativa e scadenza con orologio fittizio. Non conservare copie indefinite dei segreti per i tentativi.

### A01 · Il limite delle scritture push dipende dalla configurazione del Worker

**Medium · da verificare · 0,5–1 giorno.** `push-service/worker.ts:17-22`, `push-service/service.ts:16-23,151-176,209`, `push-service/wrangler.toml.example:15-20`.

La prima registrazione è senza account. Il controllo Origin protegge il percorso browser. La limitazione per IP esiste se è presente il binding. L’esempio prevede 20 scritture al minuto. Senza binding, registrazioni automatizzate potrebbero pesare su D1 e sulle consegne. Il limite di 20 secondi tra prove per dispositivo ha ambito diverso. Il test con binding simulato verifica il 429 (`tests/pushService.test.ts:153-167`). Nessuna evidenza che il binding manchi in produzione.

**Intervento e regressione.** Far fallire la verifica pre-release del Worker pubblico se manca il binding, mantenendo distinta la modalità locale. Aggiungere soglie aggregate di costo e verificare il caso senza configurazione e il superamento soglia con stub. Il [limitatore Cloudflare](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) non garantisce una quota globale esatta.

### I01 · Sostituzione remota recuperabile ma non atomica

**Medium · confermata · 2–4 giorni per il recupero guidato, oltre 10 per cambiare modello.** `src/services/firestoreStore.ts:762-818,834-849,975-990`, `src/features/backup/BackupActions.tsx:164-185`.

Una sostituzione autorizzata richiede la copia di recupero e confronta lo stato prima di iniziare. Per archivi grandi, più commit separano rimozioni e inserimenti. Una chiusura o un’interruzione può lasciare visibile un archivio parziale ad altri dispositivi. Le [garanzie di atomicità Firestore](https://firebase.google.com/docs/firestore/manage-data/transactions) valgono per la singola operazione atomica.

**Prova.** In `tests/emulator/firestore.e2e.ts:1470-1492` l’interruzione simulata lascia 5 spese su 205. Il ripristino dal JSON originale riporta esattamente allo stato iniziale. Il test supera l’asserzione di recuperabilità. La mitigazione del precedente audit è presente. Nessuna perdita definitiva osservata. In `tests/emulator/integrity.e2e.ts:141-154` ripetere l’unione di 3.000 righe completa il lavoro senza duplicati.

**Intervento e regressione.** Rendere riconoscibile lo stato incompleto anche dopo riavvio e guidare al confronto con la copia prima di nuove modifiche. Se serve visibilità atomica tra dispositivi, valutare versioni separate dell’archivio con selezione transazionale e Rules coerenti. Provare interruzioni in ogni fase, modifiche del secondo client, ripresa e confronto semantico finale. Conservare sempre il file originale.

### I02 · Precisione dei totali oltre il limite intero di JavaScript

**Low · confermata · 1–3 giorni.** `src/domain/history.ts:303-335`, `tests/audit/domain.test.ts:81-87`. Rischio già accettato secondo `docs/audit-tecnico.md:7-10`.

L’aggregazione con Number di 90.073 occorrenze sintetiche all’importo massimo restituisce 9.007.299.999.909.928 centesimi contro 9.007.299.999.909.927 attesi. Errore di un centesimo in un totale estremo. Nessuna modifica delle righe persistite. Il volume da solo non determina il problema.

**Intervento e regressione.** Controllare l’intervallo durante la somma, gestire esplicitamente valori non rappresentabili o usare un accumulatore esatto fino alla formattazione. Provare soglia inferiore, limite e superamento con oracolo BigInt e togliere il TODO solo a parità verificata.

### I03 · Ambiguità dell’apostrofo nei testi CSV

**Low · confermata · 0,5–1 giorno.** `src/domain/csvImport.ts:78,126`, `src/domain/backup.ts:509-523`, `tests/audit/domain.test.ts:34-45`. Rischio già accettato in `docs/audit-tecnico.md:13-14`.

Un CSV esterno con apostrofo intenzionale davanti a un indicatore di formula viene interpretato come testo protetto da Nummo. Chiamata locale a csvToImport con descrizione sintetica `'=Test` restituisce `=Test`. Può cambiare il testo o l’associazione per nome. La prova di neutralizzazione in esportazione passa. Nessuna esecuzione di formule osservata.

**Intervento e regressione.** Distinguere il CSV prodotto da Nummo tramite scelta esplicita di importazione o segnalare la trasformazione in anteprima. Mantenere la protezione in uscita e il JSON come formato fedele. Testare apostrofo letterale, spazi iniziali, delimitatori e virgolette in entrambi i percorsi.

### D03 · La procedura di generazione VAPID stampa la chiave privata

**Low · confermata per il comportamento · 0,5–1 giorno.** `push-service/keys.ts:1-6`, `docs/notifiche-push.md:123-125`.

Lo script di provisioning emette entrambe le chiavi sul terminale. Con sessioni registrate o job che conservano stdout, chi legge i log potrebbe ottenere la chiave di firma. La chiave da sola non contiene la banca dati delle sottoscrizioni. Ispezione statica, generatore non eseguito. Nessuna fuga confermata.

**Intervento e regressione.** Separare l’output pubblico dalla consegna protetta del segreto a Wrangler. Evitare terminali registrati e log CI. Provare con valori fittizi che stdout e stderr non contengano la parte privata neanche in errore. Pianificare rotazione e reiscrizione solo in caso di esposizione effettiva.

### D04 · Distribuzione Gradle senza checksum fissato

**Low · confermata per la configurazione · 0,5 giorno.** `android/gradle/wrapper/gradle-wrapper.properties:1-7`, `android/gradle/wrapper/gradle-wrapper.jar` (binario).

Il wrapper punta via HTTPS alla versione 9.9.4 e valida l’URL. Manca distributionSha256Sum. Se l’artefatto ottenuto per una nuova build differisse da quello atteso, mancherebbe questo controllo indipendente prima dell’esecuzione. Nessuna prova di alterazione.

**Intervento e regressione.** Acquisire il digest ufficiale della versione esatta, verificare separatamente il JAR e fissare il checksum secondo la [guida Gradle](https://docs.gradle.org/current/userguide/gradle_wrapper.html). Testare su cache vuota in un job senza credenziali di firma e controllare automaticamente la presenza del digest a ogni cambio di versione.

### A02 · Dati inviati all’AI e attendibilità delle proposte

**Medium · potenziale · 1–3 giorni.** `src/domain/receiptAi.ts:25-27,77-80,143-180`, `src/services/receiptAi.ts:12-37,42-61`, `src/domain/quickAi.ts:110-125,190-212`, `src/services/quickBatch.ts:11-28`, `src/features/legal/LegalDocument.tsx:39`.

Con AI abilitata e consenso pertinente, la richiesta può includere il PDF intero, immagini o testo con correzioni. Categorie e, per il testo, nomi di fondi e gruppi sono inclusi per default se disponibili e disattivabili. Un documento può contenere dati estranei all’acquisto o indurre il modello a proporre valori plausibili ma errati. Se accettati senza controllo, incidono sui conti. Le richieste consumano quota personale. Il timeout locale non certifica l’assenza di addebito.

**Prova e portata.** Il trasporto fittizio di `tests/audit/domain.test.ts:89` conferma l’inclusione della categoria e la chiave negli header. I provider sono predefiniti. Il codice impone struttura e limite di 30 voci, controlla gruppi e importi e richiede registrazione. Nessuna esecuzione di istruzioni del modello o spesa autonoma dimostrata. [OWASP sulla prompt injection](https://genai.owasp.org/llmrisk/llm01-prompt-injection/).

**Intervento e regressione.** Per nuovi utenti proporre condivisione minima, riepilogare i tipi di dati prima di inviare PDF e richiamare l’attenzione su totale, valuta e gruppo in conferma. Mantenere le scelte esistenti. Provare esclusioni con provider simulato, risposta incoerente ma formalmente valida, annullamento, doppio clic e 429. Verificare zero salvataggi prima della conferma e nessun reinvio silenzioso.

## Valutazione complessiva

La separazione dei dati remoti e la gestione delle conferme hanno buone evidenze locali. Il rischio residuo è **moderato e dipende dal dispositivo e dalla pubblicazione**. I punti più rilevanti per chi usa Nummo sono la portata dei backup, le credenziali ricordate e il recupero dopo interruzione. Per chi pubblica, la priorità è la catena degli strumenti. Nessun rilievo Critical nel perimetro esaminato. L’unico High è un avviso di dipendenza, senza raggiungibilità dimostrata dal client web. Il risultato non certifica la configurazione di alcun progetto personale o del sito attivo.

### Riepilogo

| ID | Rilievo | Gravità | Stato |
|---|---|---|---|
| D01 | tar nella CLI Firebase | High | confermata per la versione |
| P01 | Dettaglio degli scontrini nei backup | Medium | confermata |
| D02 | Avvisi transitivi Expo e CLI | Medium | confermata per le versioni |
| P02 | Chiavi ricordate oltre la sessione | Medium | confermata |
| P03 | Residui con cache persistente | Medium | potenziale |
| A01 | Limite Worker in produzione | Medium | da verificare |
| I01 | Stato parziale durante sostituzione | Medium | confermata |
| A02 | Minimizzazione e proposte AI | Medium | potenziale |
| P04 | Revoca push senza riscontro remoto | Low | potenziale |
| I02 | Somme estreme | Low | confermata |
| I03 | Apostrofo CSV | Low | confermata |
| D03 | Output del generatore VAPID | Low | confermata |
| D04 | Digest distribuzione Gradle | Low | confermata |

### Piano di intervento

1. **Prima della prossima release** — Responsabili web e build. Risolvere P01 in entrambe le lingue, trattare D01 con audit ripetuto e documentare eventuali avvisi residui. Se si pubblica il Worker, verificare A01 e precisare P04. Evitare output registrato per D03 fin da subito.
2. **Ciclo successivo** — Responsabili client e privacy. P02, P03, P04 e A02 con test multi-scheda, offline, profilo condiviso e provider simulato. Portare i test di audit in un controllo esplicito, conservando visibile il TODO.
3. **Manutenzione degli strumenti** — D02, D03, D04 con aggiornamenti separati, build riproducibili e test di compatibilità. Prima di firmare un nuovo APK verificare wrapper e distribuzione.
4. **Integrità** — I01 con recupero guidato e prova su due client. Riesaminare I02 e I03 se cambiano massimali, volumi o formati. Non cambiare silenziosamente le convenzioni dei file esistenti.

### Protezioni verificate e falsi positivi esclusi

- **Autorizzazione.** `firestore.rules:5-8,25-26,166-182,195-201,341-358,396-467` richiede UID del percorso, provider Google e proprietario configurato. La nomina è fuori dai permessi client. Validazioni per collezione, revisioni dove previste, vincoli sui campi e chiusura finale. Test in `tests/emulator/firestore.e2e.ts:85-89,1543-1573,1629-1649` coprono provider errato, query globali, estraneo, cambio account e logout. Il controllo UI del proprietario usa il server e il workspace si rimonta per UID (`src/services/ownerAccess.ts:15-18`, `src/features/storage/AdvancedRoot.tsx:171`). Un proprietario autorizzato può eliminare propri documenti. Le Rules non attestano la veridicità contabile dell’inserimento.
- **Configurazione e sessioni.** La [configurazione Firebase web](https://firebase.google.com/docs/projects/api-keys) identifica il progetto. La sola presenza della chiave pubblica non concede accesso Firestore. Anche la chiave VAPID pubblica nel worker è intenzionale. La sessione Auth usa persistenza browser, mentre `src/services/sessionHint.ts:1-16` conserva solo un’indicazione di presentazione. Il reset conserva il collegamento e, in Avanzata, la sessione (`src/services/deviceReset.ts:1-18`). Logout, azzeramento archivio ed eliminazione dell’identità sono azioni diverse. Nessuna prova che la cancellazione esterna di un account rimuova documenti, file scaricati o registrazioni storiche del gestore (`LegalDocument.tsx:32-33,42`).
- **Browser.** `firebase.json:18-51` configura nosniff, referrer policy, DENY, CSP con default negato, script propri, due origini Google e hash, attributi script esclusi. Stili inline permessi. Connessioni, immagini e frame ammettono HTTPS ampio, quindi la CSP offre contenimento limitato verso destinazioni esterne. Verificare eventuali restrizioni in modalità report con BYOF e popup Google prima di imporle. Nessuna XSS dimostrata. `src/services/browserLinks.ts:1` isola opener e referrer. `src/services/prefillLink.ts:10-23` rimuove il frammento riconosciuto, `src/domain/prefillLink.ts:22-32,59-75` normalizza i parametri. Il link prepara il modulo e richiede salvataggio.
- **Integrità.** `src/services/localDatabase.ts:96-103` attende oncomplete. `src/features/expenses/useRemoteExpenses.ts:70` verifica corrispondenza della riga, assenza di scritture pendenti e snapshot server. La suite dimostra il conflitto su revisione simultanea e il trasferimento ripetibile fra store. Una coda solo in memoria può perdersi chiudendo il processo. La biometria e il PIN salato (`src/domain/appLock.ts:13-19,71-85`) limitano l’accesso dall’interfaccia. Non cifrano IndexedDB o i download.
- **File e input.** `src/features/backup/BackupActions.tsx:20-22,100-115,263-282` limita a 64.000.000 byte e riverifica la ripristinabilità. JSON con controlli di formato, ID, riferimenti e valori, CSV con anteprima e righe scartate. Le prove rifiutano importi malformati, celle non chiuse e duplicati. Immagini fino a 25 MiB ridotte a 2.000 pixel di lato maggiore dopo decodifica (`src/features/receipts/image.ts:8-36`), PDF fino a 8 MiB con controllo del prefisso (`ScanReceiptDialog.tsx:149`). Questi limiti non misurano il picco di memoria su telefono né validano integralmente un PDF.
- **PWA.** `public/sw.js:93-151,178-191,240-265` conserva pagina e risorse della shell, usa la rete per le navigazioni con fallback, sostituisce la pagina dopo i file necessari, limita le richieste gestite a GET stessa origine e ricontrolla l’origine al click. Nessuna strategia di cache dei POST AI o delle risposte Firestore esterne. I test simulati `tests/serviceWorker.test.ts:180-254,278-328` coprono aggiornamento interrotto, offline, notifica e rinnovo. Un dispositivo offline può continuare a eseguire la versione precedente.
- **Push.** `push-service/service.ts:25-55,103-122,150-219` usa allowlist di destinazioni HTTPS e origini, SQL parametrizzato per i valori, lettura limitata a 8 KiB, prova del segreto per la sottoscrizione esistente, risposte no-store e controllo del rinnovo. Health espone dati pubblici. I test `tests/pushService.test.ts:31-53,192-223` confermano i rifiuti previsti. L’endpoint da solo non basta a modificare un’iscrizione.
- **AI e log.** `src/services/receiptAi.ts:12-37,42-61` rifiuta redirect, omette cookie e referrer, disabilita cache e gestisce timeout e annullamento. OpenAI riceve store disattivato (`src/domain/receiptAi.ts:169`). Nessuna deduzione sulla retention effettiva del provider. Non rilevata telemetria applicativa esplicita nei percorsi esaminati. Il login Android registra tipi di errore (`GoogleSignIn.kt:51,66`). I log dell’SDK e dell’infrastruttura richiedono verifica separata.
- **Android.** Percorsi Kotlin relativi a `android/app/src/main/kotlin/app/nummo/android/`. `MainActivity.kt:462-473,508-521,548,665-668` disabilita accesso a file e content URI e verifica pagina e origine chiamante per il ponte. `Updater.kt:92-101,146-147,196-206` confronta il digest se disponibile e controlla pacchetto, versione e firmatari. `android/app/src/main/AndroidManifest.xml:34-35,77-79` disabilita backup e limita i receiver. Verifiche statiche.
- **Build e distribuzione.** `scripts/build-cloud.ts:19-55` filtra variabili, disabilita dotenv Expo e ispeziona JS. `scripts/deploy-hosting.ts:14-42` verifica argomenti, progetto e build, separando Hosting dalle Rules. Nessuna pipeline CI/CD versionata rilevata. Su 1.138 voci di pacchetto del lock tutte hanno URL del registro npm e campo integrity SHA-512. Le 1.118 presenti su disco coincidono per versione, npm ls termina senza errori. Il confronto non ricalcola gli hash dei contenuti installati.
- **Manutenzione.** Hook di installazione in @firebase/util, protobufjs e re2 (`package-lock.json:3268,12379,12519`). re2 può acquisire un binario o compilare localmente. Controllare la provenienza dell’artefatto in build isolata. Deprecazioni del lock per glob, json-ptr, node-domexception e uuid. npm outdated segnala nove dipendenze dirette, incluse React, React DOM, React Native, Paper, React Native Web, TypeScript, CLI e due pacchetti di tipi. Soltanto i due pacchetti di tipi hanno versioni wanted diverse dalle installate. Nessuna prova di pacchetto malevolo o abbandono basata sulla sola data o deprecazione.

### Limiti e verifiche mancanti

Non sono stati verificati Hosting effettivo, header dal CDN, progetti personali, IAM, domini OAuth, revoca reale dei token, eventuali privilegi Admin, configurazione dei provider, quote o fatturazione. Non sono stati interrogati D1, log Cloudflare, cron, servizi di consegna, fornitori AI o account storici. Non risultano prove end-to-end di cancellazione presso terzi. Nessun parere di conformità normativa.

Restano da verificare logout con cache persistente multi-scheda, PWA installata e aggiornamento reale, browser diversi da Chromium, WebView e autorizzazioni su dispositivo fisico, firma e provenienza degli artefatti Android, advisory Maven/Gradle, storico Git, pipeline esterne e riproducibilità da installazione pulita. Le prove di concorrenza riguardano gli scenari delle suite. Non è stato svolto un penetration test.

### Checklist prima della release

- [ ] Confrontare informativa IT/EN e JSON v15 con ricevute, storico AI e copie di recupero. Aggiornare la data dell’informativa.
- [ ] Eseguire installazione isolata da lock, audit completo e ridotto e confronto con le mappe della build candidata. Documentare proprietario e scadenza per ogni eccezione High.
- [ ] Eseguire typecheck, suite Node, audit di dominio, emulatori demo, integrità Chromium e stress. Rendere visibili fixture mancanti e TODO.
- [ ] Confrontare le due Rules e quelle destinate al progetto autorizzato. Verificare provider Google, UID proprietario, domini, IAM e assenza di accessi inattesi su ambiente di prova.
- [ ] Provare pending offline, conflitto fra dispositivi, logout con due schede, cambio UID e pulizia di bozze, cache e chiavi secondo le scelte dell’utente.
- [ ] Verificare ripristino dal JSON originale dopo interruzione e rifiuto della copia obsoleta. Non usare dati reali.
- [ ] Controllare hash CSP, header e 404 degli asset in anteprima autorizzata. Provare aggiornamento parziale, apertura offline e rientro online con PWA installata.
- [ ] Verificare consensi per destinazione e tipo di dato, esclusione dei nomi, assenza di credenziali nei log, cancellazione e nessuna registrazione automatica delle proposte AI.
- [ ] Per push, controllare origini, binding, cron, revoca offline, scadenze e gestione privata delle chiavi. Verificare che gli avvisi su schermo bloccato siano appropriati.
- [ ] Per Android, verificare wrapper, URL HTTPS, certificato, versione crescente, autorizzazioni e comportamento del ponte su dispositivo di prova.
- [ ] Registrare commit, risultati, limiti e destinazione. Autorizzare separatamente Hosting, Rules, Worker e APK prima di pubblicare.
