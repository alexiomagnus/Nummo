# Audit di sicurezza, affidabilità e prestazioni di Nummo

30 novembre 2026 · checkout applicativo esaminato `d7878fb`. Le misure e le valutazioni descrivono quel checkout.

> **Stato al 24 dicembre 2026.** Il testo sotto resta quello dell'audit, compresi piano di intervento e verdetto. Rilievi
> affrontati dopo: S1, S2, R1, R2 e R4 (`abb95e2`), con chiavi AI non salvate per impostazione predefinita e avviso se la cache
> resta (S4, `9f96cd9`), CSP completa e origine del ponte verificata (S3, `67394f6`), avviso di uscita con scritture in attesa (parte di R5, `67394f6`).
> Codice di Avanzata separato (`d7ccff8`) e righe di Uscite virtualizzate (`416ce7a`). Dei tre TODO in `tests/audit/domain.test.ts`
> resta solo R3, **rischio accettato** dal proprietario il 24 dicembre 2026: serve un totale oltre circa 90.000 miliardi di euro, i singoli importi
> restano esatti e il test resta come TODO a documentare il limite. S5 è risolto con la prova di possesso (`da4e462`, [notifiche](notifiche-push.md#come-funziona)). R6 è risolto (`60b31a8`) con il confronto fra righe e pagamenti in archivio
> ([architettura](architecture.md#backup-compatibilità-e-privacy)). La concorrenza di R5 è risolta (`29718d3`, sito e Rules): liste e template
> scrivono solo i campi cambiati, le modifiche tardive a liste registrate sono rifiutate e i prodotti orfani eliminati.
> **S6, rischio accettato** dal proprietario il 24 dicembre 2026: l'import CSV toglie ancora l'apostrofo iniziale davanti a `=`, `+`, `-` o `@`,
> anche se faceva parte del testo. Il caso è raro e il backup JSON conserva i testi fedelmente.
> Le due discrepanze documentali segnalate sotto (service worker e Indietro su Android) sono corrette nelle rispettive guide.
> **S7, nuova scansione** (Expo 58.1.4, Firebase 13.1.0): 27 pacchetti segnalati (2 critici, 6 alti, 18 moderati, 1 basso), 12 con
> `--omit=dev`. Nessuno di quelli con un avviso diretto è nella source map del bundle cloud. Critici: `cross-spawn` (solo Windows, strumenti) e
> `websocket-driver` (Realtime Database di Firebase in Node, non usato). Applicato `npm audit fix` senza `--force` (Expo 58.1.5, Firebase 13.5.1,
> Firebase CLI 15.40.0): restano 16 segnalazioni, 0 critiche e 1 alta (`tar`, da Firebase CLI), tutte negli strumenti. `googletagmanager.com` nel
> bundle di Avanzata è solo l'elenco degli script ammessi dall'SDK: Nummo non usa Analytics e la CSP non lo consente.

L'isolamento Firestore ha superato le prove con proprietario, estraneo e sessione anonima. I rilievi con effetto diretto sono il consenso incompleto per la scansione AI e un import CSV che accetta alcuni input malformati. In Avanzata, il ripristino con sostituzione può interrompersi dopo aver già cancellato dei dati. Su Chromium il collo di bottiglia con uno storico voluminoso è Uscite. L'audit ha usato solo archivi e identità sintetici.

## Architettura verificata

| Ambiente | Componenti e confine |
| --- | --- |
| Standard | Expo, Metro, React Native Web, React, Paper e TypeScript strict. Dati in IndexedDB, transazioni atomiche e aggiornamenti tra schede via BroadcastChannel. Nessuna inizializzazione Firebase durante l'uso di Standard. |
| Emulator | Auth e Firestore su loopback con progetto `demo-nummo` e identità demo. Stesso adapter Firestore dell'app. La suite usa le Rules del checkout e un seed isolato. |
| Hybrid | Login Google reale e Firestore su loopback con lo stesso ID progetto. Il test del runner usa Expo simulato e un progetto fittizio. Controlla readiness, riuso, export e arresto. |
| Cloud | Google Auth e Firestore del proprietario. Il bootstrap verifica la configurazione, la build cloud disattiva il caricamento dotenv di Expo e controlla l'output. L'analisi del bundle ha usato una configurazione fittizia e un dominio riservato `.invalid`. |
| Android e servizi opzionali | WebView Kotlin con ponte per Google, biometria, file, notifiche e aggiornamento APK. Service worker per notifiche e pagina offline. Worker push con D1 o servizio locale con SQLite. La scansione degli scontrini chiama direttamente il fornitore AI scelto. |

La navigazione è uno stato React. Le pagine leggono e scrivono attraverso `DataStore`. Il modulo delle spese applica validazione di dominio e conferma distinta dalla coda. Backup JSON v12 con lettori storici, import CSV con preflight e unione, sostituzione JSON con conferma. Per gli invarianti si vedano [architettura](architecture.md), [Firebase personale](firebase-personale.md), [regole funzionali](funzionalita.md) e [notifiche](notifiche-push.md).

## Sicurezza

| Problema | Gravità | File interessato | Test ed esito | Soluzione |
| --- | --- | --- | --- | --- |
| S1. La scansione invia al fornitore AI anche i nomi delle categorie. Il modal menziona la foto e l'informativa Standard afferma che le categorie restano nel browser. | MEDIO | [receiptAi.ts](../src/domain/receiptAi.ts), [ScanReceiptDialog.tsx](../src/features/receipts/ScanReceiptDialog.tsx), [LegalDocument.tsx](../src/features/legal/LegalDocument.tsx) | **Verificato.** Il trasporto fittizio intercetta il nome sintetico nel corpo della richiesta. L'API key rimane nell'header, il client omette cookie e cache HTTP. | Classificare la categoria sul dispositivo oppure dichiarare esplicitamente i dati che accompagnano la foto nel consenso e nell'informativa prima del primo invio. |
| S2. Le chiavi AI persistono in chiaro nel profilo browser, per fornitore. Sessione Firebase e archivio locale hanno lo stesso confine di fiducia dell'origine. Il PIN e la biometria proteggono l'interfaccia. | MEDIO | [aiSettings.ts](../src/features/receipts/aiSettings.ts), [firebase.ts](../src/services/firebase.ts), [localDatabase.ts](../src/services/localDatabase.ts), [appLock.ts](../src/domain/appLock.ts) | **Verificato nel codice.** Lettura e scrittura in localStorage per le chiavi, `browserLocalPersistence` per Auth, normali object store per Standard. Nessuna estrazione di credenziali o accesso a profili reali. | Offrire persistenza delle chiavi su scelta esplicita e un percorso di rimozione su dispositivo condiviso. Valutare la cifratura di Standard solo con un modello di minaccia e un recupero definiti. |
| S3. La CSP limita framing, object, form e base, ma manca una direttiva per script, connessioni o frame caricati dall'app. La WebView registra un bridge JavaScript con funzionalità sensibili. | MEDIO | [firebase.json](../firebase.json), [MainActivity.kt](../android/app/src/main/kotlin/app/nummo/android/MainActivity.kt), [NummoBridge.kt](../android/app/src/main/kotlin/app/nummo/android/NummoBridge.kt) | **Configurazione verificata, impatto potenziale.** Il codice limita la navigazione interna all'origine dell'app e disabilita accesso a file e content URI. Nessuna XSS dimostrata. Accessibilità del bridge da frame estranei non provata su Android. | Introdurre CSP con report e poi enforcement e restringere il ponte all'origine fidata. Provare OAuth, immagini, provider AI, Worker e flussi WebView prima di applicarla. |
| S4. Con cache persistente, un'altra scheda può impedire la rimozione dei dati Firestore su disco. L'esito del tentativo di pulizia viene assorbito. | MEDIO | [firebase.ts](../src/services/firebase.ts), [App.tsx](../App.tsx), [Firebase personale](firebase-personale.md) | **Verificato come percorso di gestione nel codice e documentato.** Il cambio UID nel client emulato perde accesso ai dati sul server. Residuo su disco e revoca con stesso UID offline richiedono prova multi-scheda in browser con cache persistente. | Segnalare l'esito della pulizia, coordinare le schede e provare logout, cambio UID e revoca offline. |
| S5. Il servizio push usa allowlist Origin, limite per IP quando configurato e un identificativo derivato dall'endpoint. Le operazioni esistenti non richiedono una prova indipendente di possesso. | MEDIO | [service.ts](../push-service/service.ts), [worker.ts](../push-service/worker.ts), [sw.js](../public/sw.js) | **Potenziale.** Il codice conferma il modello del controllo. L'impatto su una sottoscrizione esistente dipende dalla conoscenza dell'endpoint. Itinerari e interruzioni verificati nei test di servizio esistenti. Nessuna prova contro Worker pubblico o servizi di consegna. | Usare un'autorizzazione per sottoscrizione per modifica, snooze, rinnovo e revoca. Limitare la dimensione anche mentre si legge il body. |
| S6. Importare dal foglio e reimportare dati esportati può cambiare un testo che iniziava intenzionalmente con apostrofo seguito da un carattere formula. | BASSO | [csvImport.ts](../src/domain/csvImport.ts), [backup.ts](../src/domain/backup.ts) | **Verificato per ispezione.** `unprotect` rimuove l'apostrofo in quel caso. Il test difensivo conferma neutralizzazione in uscita su descrizione, categoria, fondo ed esercente. La valutazione delle formule dipende anche dal programma del foglio. | Rendere distinguibile la protezione di Nummo dai testi già preceduti da apostrofo. Mantenere il JSON come formato di backup fedele. |
| S7. Advisory transitivi nel lockfile. | INFORMATIVO per il bundle web, da valutare per tooling | [package-lock.json](../package-lock.json) | **Verificato.** Il report npm è descritto sotto. I quattro pacchetti direttamente segnalati nell'albero `--omit=dev` sono assenti dalla source map del bundle cloud sintetico. | Aggiornare tramite i pacchetti padre quando le loro versioni portano patch compatibili. Ricontrollare bundle, emulatori e build. |

### Autenticazione, autorizzazione e dati locali

- `onAuthStateChanged` governa la UI, il suggerimento locale di sessione determina la schermata di avvio. Un cambio UID rimonta il workspace e invalida la risposta asincrona del precedente controllo proprietario. Le Rules giustificano ogni accesso con Google come provider, UID coincidente e proprietario configurato. Solo Admin/Console può nominare il proprietario. Query globali, percorsi ignoti, letture anonime e modifica o cancellazione di una spesa altrui sono state rifiutate in emulazione.
- Il test rinnova un token Auth demo, verifica accesso persistente dopo il rinnovo, disconnette e usa un secondo UID sullo stesso client. Il logout dell'app attende scritture pendenti fino a 5 secondi. In caso di timeout resta visibile l'errore e l'uscita può essere riprovata. Restano da provare Google OAuth reale, revoca e scadenza reale, sessione ripristinata in due schede e flush della cache su Android.
- Le ricerche sui sink DOM non hanno rilevato uso applicativo di `dangerouslySetInnerHTML`, `innerHTML` o valutazione dinamica di stringhe. Il test Chromium passa un frammento HTML inerte nella descrizione, registra la spesa e verifica che in Uscite rimanga testo. Il codice usa React per renderizzare anche nomi di categoria, esercente e risultati. Il test dinamico copre il percorso descrizione → IndexedDB → Uscite. Gli aggiornamenti APK verificano provenienza e pacchetto, firma del firmatario installato e digest quando disponibile. [Updater.kt](../android/app/src/main/kotlin/app/nummo/android/Updater.kt)
- Standard è un archivio del dispositivo senza account. Il cambio modalità seleziona l'archivio e il trasferimento è una procedura separata. Le spese Standard restano leggibili riaprendo Standard sullo stesso profilo. Gli archivi corrotti sono rifiutati dai decoder e gli errori dei listener arrivano alla UI. Cache API contiene pagina e font offline, mentre le spese usano IndexedDB o l'SDK Firestore. Backup scaricati e copie esterne restano file finanziari in chiaro.

### Dipendenze

`npm audit` ha restituito **24 pacchetti segnalati** nell'albero completo (4 alti, 20 moderati) e **12** con `--omit=dev` (4 alti, 8 moderati). Sono conteggi che includono i pacchetti padre toccati dalle dipendenze transitive. `npm ls --all` ha concluso con exit 0. `npm outdated --all` indica, fra le dipendenze dirette, Firebase 13.1.0 → 13.4.0, Firebase CLI 15.34.2 → 15.37.0 ed Expo 58.0.22 → 58.0.26 nel range corrente. TypeScript 7 è fuori dal range del progetto. Il lockfile contiene 7 voci deprecate, tutte transitive. Fra queste, `json-ptr@3.1.1`, `node-domexception@1.0.0` e `uuid@9.0.1`. La deprecazione della versione documenta un rischio di manutenzione. Lo stato di abbandono dei singoli progetti richiede una verifica separata del maintainer.

- Il percorso alto risale a `@grpc/grpc-js@1.9.16`, con requisiti relativi all'autorizzazione dei certificati su server gRPC Node. Nummo browser usa il client Firestore ESM. Il processo emulator usa la libreria Node, ma nella prova è un client sintetico su loopback. [Advisory grpc-node](https://github.com/advisories/GHSA-m9gg-hp2v-232j)
- `glob@13.0.6` e `minimatch@10.2.6` passano per Expo e Metro. `node-forge@1.4.2` passa per tooling Expo e code signing. Nessun percorso identificato da descrizioni, ricerche o import utente a questi moduli Node nella webapp. L'albero completo include anche advisory transitivi legati al tooling Firebase, fra cui OpenTelemetry e UUID. [Advisory glob](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4) · [Advisory minimatch](https://github.com/advisories/GHSA-g3hv-75wg-m249) · [Advisory node-forge](https://github.com/advisories/GHSA-w4xr-hqv8-ch44)
- Il confronto per sorgente nella source map cloud ha trovato Firebase Auth/Firestore ESM, React, React DOM e Paper. I quattro moduli direttamente segnalati da `--omit=dev` hanno zero sorgenti. Il controllo di dipendenze riguarda questo lockfile npm e la build esaminata. Restano da valutare dipendenze native Gradle, immagini di build e policy CI.

## Affidabilità e integrità

| Problema | Gravità | Evidenza | Correzione proposta |
| --- | --- | --- | --- |
| R1. Il CSV accetta raggruppamenti monetari incoerenti. | MEDIO | **Verificato.** `1.2,34` viene importato come 1.234 centesimi. Il parser rimuove i punti prima di validare. | Verificare la sintassi del raggruppamento prima della normalizzazione e mostrare il numero della riga. |
| R2. Una cella finale con virgolette non chiuse viene accettata. | MEDIO | **Verificato.** Un file sintetico troncato alla fine dell'importo può essere importato. | Segnalare file malformato durante il preflight e impedire scritture da quel file. |
| R3. Sopra l'intervallo intero sicuro i totali possono variare di centesimi. | BASSO | **Verificato.** Con 90.073 importi al massimo ammesso, il totale di un singolo mese è maggiore di un centesimo del riferimento BigInt. I singoli record restano esatti. | Usare somme esatte o intercettare il superamento con messaggio esplicito in aggregazione. |
| R4. Sostituzione Firestore a più gruppi con eliminazioni prima della riscrittura. | ALTO per il recupero | **Ordine verificato nel codice.** Ogni commit può riuscire prima di una disconnessione o conflitto successivo. L'interfaccia offre backup preliminare e avviso di risultato parziale. L'interruzione tra gruppi rimane da provare con arresto controllato. | Rendere possibile riprendere o recuperare l'operazione con stato persistente. Controllare revisioni prima delle cancellazioni e provare un ripristino interrotto. |
| R5. Le scritture in attesa possono perdersi chiudendo una sessione con cache in memoria. Modifiche rapide a liste e template usano scritture differite senza confronto di revisione. | MEDIO | **Verificato nel codice.** Il test offline esistente prova coda, riconnessione e una sola spesa. L'effetto della chiusura a metà e la corsa tra più dispositivi su liste/template restano da provare. | Esplicitare rischio e stato IN ATTESA vicino all'azione, definire precedenza e proteggere modifiche concorrenti a campi distinti. |
| R6. Lo stesso CSV è ripetibile con lo stesso contesto. Due esportazioni parzialmente sovrapposte o con associazioni cambiate possono avere semantica diversa. | BASSO | **Potenziale.** Il sorgente deriva gli ID da data, descrizione, importo, associazioni e posizione fra righe identiche. Suite esistente conferma ripetizione dello stesso import e due acquisti davvero uguali. | Mostrare le collisioni o corrispondenze candidate nel preflight, preservando le transazioni identiche legittime. |

Spese e movimenti usano centesimi interi, date civili di Roma e timestamp UTC. I test hanno coperto confine di Capodanno a Roma, anno corrente e precedente, importi negativi e fuori scala, data civile invalida, caratteri non ASCII, ricerca, ordinamento e backup con ID duplicato. L'integrazione Firestore copre modifica/cancellazione con revisione obsoleta, coda offline, conflitti, liste, categorie, fondi e ripetizione import. Le prove locali già esistenti coprono transazioni atomiche in memoria, dati corrotti e migrazioni. Il browser ha percorso l'apertura di un archivio IndexedDB v1 sintetico, aggiornamento di schema, salvataggio e persistenza dopo navigazione.

Altre due discrepanze documentali emerse durante l'audit:

- La guida Firebase indica l'assenza di un service worker. Il checkout lo registra e mostra una pagina offline. [Firebase personale](firebase-personale.md#offline-e-dispositivi) · [Service worker](../public/sw.js)
- La guida dell'interfaccia indica che Android passa direttamente in secondo piano quando manca uno strato da chiudere. Il codice prova prima a tornare nella cronologia WebView, come già indicato in HANDOFF. [Interfaccia](interfaccia.md#overlay-indietro-e-tastiera) · [MainActivity.kt](../android/app/src/main/kotlin/app/nummo/android/MainActivity.kt)

## Prestazioni frontend e PWA

### Avvio su Chromium

Chromium 158 headless, rendering software, server HTTP locale con Brotli. Tre profili nuovi per viewport, cache HTTP disabilitata al primo caricamento, una categoria sintetica in IndexedDB v1. In mobile, viewport 412×915, DPR 2,625, CPU 4× più lenta, RTT simulato 150 ms e 1,6 Mbit/s in download. In desktop, viewport 1280×900, CPU 1× e rete locale. La milestone "Navigazione pronta" è un'osservazione del DOM. Il tempo di interazione è la durata del salvataggio visibile all'API Event Timing per l'input CDP, un campione di laboratorio. L'INP di sessione e i percentili sul campo richiedono una raccolta separata.

| Metrica, mediana di 3 prove | Desktop | Mobile simulato |
| --- | ---: | ---: |
| TTFB | 2,8 ms | 152 ms |
| FCP | 348 ms | 5.220 ms |
| LCP | 520 ms | 5.220 ms |
| CLS iniziale | 0 | 0,000006 |
| Navigazione pronta | 897 ms | 7.789 ms |
| Interazione di salvataggio | 56 ms | 280 ms |

L'entrypoint demo pesa **2.934.924 byte** grezzi, **762.348 gzip** e **595.936 Brotli**. Chromium riporta circa **596 kB** trasferiti per lo script. L'export emette un solo JS iniziale. Alla banda simulata, il solo payload Brotli ha una durata teorica di circa 3 s. Metro include Auth e Firestore anche nel bundle che apre Standard, perché il grafo delle modalità è condiviso. `VisitedSection` differisce il primo montaggio delle viste e le mantiene montate dopo la prima apertura. Lo split del codice di Avanzata è il candidato principale per ridurre la parte di avvio legata a download ed esecuzione. Il beneficio esatto richiede una build di confronto e una verifica su entrambe le modalità. [app.json](../app.json) · [App.tsx](../App.tsx) · [Workspace.tsx](../src/features/workspace/Workspace.tsx)

Il test ha verificato il controllo effettivo del service worker, nessun errore di installabilità segnalato da Chromium e due sole risorse in Cache API, pagina e font offline. Dopo l'interruzione del server locale, una navigazione nuova mostra il fallback "Sei offline". Ripristinato il server, riapertura e spesa Standard persistono. Il service worker usa prima la rete per HTML e lascia gli asset applicativi alla cache HTTP. Gli unit test del worker coprono eliminazione della vecchia cache offline e fallback. Installazione tramite UI del sistema, aggiornamento di una PWA già installata e avvio Android a freddo richiedono prove dedicate.

### Archivio Standard con 10.000 spese sintetiche

Chromium 412×915, CPU 4×, touch emulato, tre passaggi dopo un import unione dall'interfaccia. Il tempo è misurato fino allo stato visibile. JS heap è quello del renderer e i gap sono intervalli tra callback `requestAnimationFrame`.

| Misura | Mediana o campione | Intervallo osservato |
| --- | ---: | ---: |
| Import unione, un passaggio | 4.995 ms | gap massimo 1.283 ms |
| Ricarica fino alla navigazione | 2.766 ms | 1.406–3.435 ms |
| Uscite | 2.144 ms | 1.849–3.801 ms |
| Analisi | 618 ms | 472–1.109 ms |
| Fondi | 766 ms | 650–829 ms |
| Liste | 360 ms | 315–510 ms |
| Dettaglio Altre categorie | 282 ms | 273–338 ms |
| Heap dopo ogni iterazione | 29,4 MB | 29,1–29,4 MB |

Uscite apre 50 righe e monta le successive a gruppi. Ha fatto registrare circa 890–1.395 ms di script e gap fino a 483 ms. Il dettaglio di Altre categorie, già virtualizzato, resta a circa 2.400 nodi all'apertura e 2.684 durante scroll. Anche lì un fling di stress evidenzia pause del thread principale fino a 183 ms. La traccia aggregata per vista attribuisce il carico soprattutto a script, stili e layout. Manca un profilo di commit React che attribuisca il costo alle singole righe. La priorità è profilare Uscite e confrontare il riuso di `WindowedList` con le intestazioni e le soglie correnti. [ExpenseList.tsx](../src/features/history/ExpenseList.tsx) · [WindowedList.tsx](../src/components/WindowedList.tsx)

Il benchmark Node delle funzioni pure, fino a 50.000 spese, ha misurato circa 842 ms per lettura e validazione del backup, 210 ms per la sua produzione, 71 ms per il piano di import, 64 ms per i fondi e 31 ms per il raggruppamento mensile di Uscite. È un riferimento per individuare lavoro CPU spostabile dall'interfaccia. Le misure su JavaScript e DOM non attestano fluidità reale, RAM nativa, batteria, frame del compositor, GPU o 90/120 Hz. [Procedura su dispositivo](avvio-prestazioni.md#procedura-sul-pixel-8-da-eseguire-nessuna-misura-reale-dellavvio-finora)

### Firestore

Il workspace monta **9 listener di collezione** anche prima di aprire le relative viste, oltre al controllo proprietario sul server. I listener si rimuovono allo smontaggio degli hook. Spese, ricevute, liste e altre collezioni sono scaricate come insiemi interi. Non è emerso un ciclo di letture per riga nell'apertura ordinaria. La rinomina esercente invece legge per `merchant_id` e rilegge i risultati in transazioni da 100 per controllare la revisione. L'export effettua dieci letture logiche lato SDK, una per ciascun insieme di dati e quella del budget, oltre al lavoro necessario per produrre il file. Le query puntuali per esercente e per documento non richiedono un nuovo indice composito nel codice ispezionato.

Il test SDK ha ricevuto **205 record al primo snapshot confermato** e **205 dopo la modifica di un record** da un secondo client, rispettivamente a **29 ms** e **62 ms** dall'iscrizione nell'ultima esecuzione. Indica lavoro ripetuto di parsing lato app. Il conteggio dei record consegnati al callback non equivale a documenti fatturati o richieste HTTP. Anche gli eventi di metadati usano il decoder di tutta la collezione e un array nuovo, che può invalidare i calcoli memoizzati. Passi misurabili sono la gestione incrementale di `docChanges` con errori espliciti per i record invalidi e la sottoscrizione su richiesta per dati che servono solo a schermate secondarie. Queste modifiche richiedono prove di readiness e riconnessione prima di un intervento. [firestoreStore.ts](../src/services/firestoreStore.ts) · [Workspace.tsx](../src/features/workspace/Workspace.tsx)

## Test eseguiti e riproduzione

| Suite | Stato e copertura |
| --- | --- |
| `npm run check` | **658 passati**. Typecheck, test rapidi di dominio e componenti di infrastruttura, build demo. |
| Firestore emulato, runner audit | **31 passati**, inclusi suite padre e **30 sottoprove**. 25 casi esistenti e 5 nuovi, su isolamento a livello documento e collezione, query fuori scope, protezione configurazione, refresh/cambio account e volume degli snapshot. |
| Hybrid, Expo simulato | **9 passati**, inclusi test padre e 8 casi. Avvio, riuso, porta occupata, arresto, export, riavvio e gestione degli errori. |
| Audit Node | **5 passati, 3 TODO con asserzione fallita attesa**. Validazione monetaria e civile, CSV testuale, ricerca e aggregazione, backup corrotto e confine di invio AI. I TODO riproducono R1, R2 e R3. Hanno exit 0 e restano visibili nell'output. |
| Audit Chromium | **Due serie riuscite di 6 passaggi**, tre desktop e tre mobile ciascuna. Le mediane riportate sono della seconda serie, eseguita dopo le altre suite. Prefill letterale, migrazione e reale salvataggio Standard, rendering in Uscite. Il primo run di ciascun profilo controlla installabilità, cache, fallback e riapertura. |
| Benchmark | **Completati** 3 passaggi di navigazione con Chromium e 7 volumi Node da 100 a 50.000 record. Nessuna soglia temporale rigida nella suite. |
| Dipendenze | Scansioni npm completate. Exit 1 da `npm audit` per gli advisory e da `outdated` per pacchetti fuori data. Nessun aggiornamento. |
| Mancanti | OAuth e refresh/revoca reali, cache Auth/Firestore multi-scheda, bilancio letture e quote cloud, crash durante ripristino remoto, PWA installata con update, WebView su telefono, test su Excel/LibreOffice e misure sul campo. Servono ambiente QA dedicato, browser multipli e dispositivo fisico. |

Il comando standard emulator ha incontrato il blocco loopback del sandbox al primo tentativo e la porta Firestore 8180 occupata una volta abilitato loopback. Il runner audit usa porte proprie e una cartella temporanea. Il test hybrid è riuscito con loopback abilitato. I primi tentativi Chromium sono serviti a correggere la sonda, a fornire una categoria valida per salvare e a simulare l'interruzione al livello del server. Le prove concluse usano la sonda finale.

Dalla radice del repository, con una versione Node ammessa, Java e Chromium locale:

```sh
npm run check
node scripts/check-docs.mjs
node --test --experimental-test-isolation=none tests/audit/domain.test.ts
node tests/audit/emulator.mjs
npm run test:hybrid
node tests/audit/browser.mjs dist-demo 3
node scripts/bench-data.ts

audit_data="$(mktemp -d)"
node scripts/generate-volume.ts "$audit_data"
node scripts/measure-volume.mjs dist-demo "$audit_data/nummo-volume-10000.json" --runs 3 --out "$audit_data/mobile.json"

npm ls --all
npm audit
npm audit --omit=dev
npm outdated --all
```

La suite emulator richiede porte loopback libere 29199, 28180, 24400 e 24500. Usa e rimuove solo la propria cartella temporanea. Se una di queste porte è già in uso, mantenere in esecuzione il servizio dell'utente e spostare le porte della suite. Chromium crea un profilo nuovo per iterazione, usa un server effimero e blocca la risoluzione dei domini esterni.

Per controllare quali moduli raggiungono il bundle cloud:

```sh
audit_dist="$(mktemp -d)"
EXPO_NO_DOTENV=1 EXPO_PUBLIC_NUMMO_BACKEND=cloud \
  ./node_modules/.bin/expo export --platform web --output-dir "$audit_dist" --source-maps
node --input-type=module - "$audit_dist" <<'JS'
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
const dir = join(process.argv[2], '_expo/static/js/web');
const mapFile = readdirSync(dir).find((name) => name.endsWith('.map'));
const sources = (map) => map.sources ?? map.sections.flatMap(({ map }) => sources(map));
const names = sources(JSON.parse(readFileSync(join(dir, mapFile), 'utf8')));
for (const name of ['@grpc/grpc-js', 'node-forge', '/glob/', 'minimatch', '@firebase/auth', '@firebase/firestore']) {
  console.log(name, names.filter((source) => source.includes(name)).length);
}
JS
```

## Piano di intervento

| Priorità | Problema e causa | File e modifica proposta | Beneficio atteso ed effetti collaterali |
| --- | --- | --- | --- |
| **1 — Indispensabile** | S1, il prompt trasmette nomi di categorie e il consenso descrive solo la foto. | `receiptAi.ts`, `ScanReceiptDialog.tsx`, `LegalDocument.tsx` e traduzioni. Preferire classificazione locale o, se i nomi servono, mostrare prima dell'invio ciò che esce dal dispositivo e aggiornare il consenso/versione legale. | Riduce l'esposizione o rende il consenso aderente al flusso. La classificazione locale può cambiare la qualità dei suggerimenti. |
| **1 — Indispensabile** | R1/R2, normalizzazione monetaria permissiva e troncamento CSV accettato. | `csvImport.ts` e UI del preflight. Validare struttura e raggruppamenti prima della conversione, mostrando gli errori della riga. | Evita import con centesimi interpretati male o lettura incompleta. Conservare i formati italiani, ISO, punti decimali e celle quotate legittime già supportati. |
| **1 — Indispensabile per il ripristino remoto** | R4, cancellazioni Firestore già confermate prima della fine. | `firestoreStore.ts`, `BackupActions.tsx`. Prima verificare l'interruzione su archivio demo, poi prevedere ripresa con controllo revisioni e una copia di recupero verificata. | Riduce la perdita in caso di interruzione o uso simultaneo. Introduce passaggi, stato e letture aggiuntive. |
| **2 — Importante** | S2/S4, segreti persistenti e pulizia silenziosa in più schede. | `aiSettings.ts`, `firebase.ts`, UI di archiviazione. Offrire sessione sola memoria per le chiavi AI, avvisare se la cache resta e collaudare cambio account. | Riduce i residui su dispositivi condivisi. Può richiedere reinserimento chiave e chiusura schede. |
| **2 — Importante** | S3/S5/S7, difesa in profondità e dipendenze di build. | `firebase.json`, bridge Android, servizio push e lockfile. Procedere con CSP e origine esplicita, prova di possesso per le sottoscrizioni e patch coordinate dei pacchetti padre. | Riduce il raggio d'impatto di future regressioni. Verificare OAuth, provider, WebView e migrazione delle sottoscrizioni. |
| **2 — Importante** | La partenza lenta scarica un bundle unico e Uscite monta righe pesanti. | `App.tsx`, `Workspace.tsx`, `ExpenseList.tsx`, `WindowedList.tsx`. Misurare separazione di Avanzata e virtualizzazione di Uscite con gli stessi profili. | Meno JS prima di Standard e meno righe attive. Possibili ritardi alla prima apertura di Avanzata e regressioni in focus, salto o scroll se cambia il rendering. |
| **2 — Importante** | Snapshot rivalidati e coda offline con conferme diverse da store a store. | `firestoreStore.ts`, `useRemoteExpenses.ts`, hook di liste/template e `Workspace.tsx`. Ridurre parsing ripetuto e rendere verificabili le operazioni differite e concorrenti. | Meno CPU e meno conflitti silenziosi. Rischio di perdere transizioni di metadati se si confonde cache con conferma. |
| **3 — Miglioramenti** | R3/R6, domini di aggregazione estremi e riconciliazione CSV fra file. | `history.ts`, `csvImport.ts`, formatter, anteprima. Somme esatte e avviso su possibili sovrapposizioni. | Totali deterministici anche al limite. Valutare costo, serializzazione e falsi duplicati. |
| **3 — Miglioramenti** | Alcune viste e import bloccano il thread in scenari voluminosi. | `BackupActions.tsx`, parser e navigazione. Dopo profilazione, valutare parse in worker e caricamento mirato delle pagine secondarie. | Migliore reattività mentre si importa. Tempo totale e memoria possono crescere per copie e comunicazione con il worker. |

## Verdetto

1. **Vulnerabilità?** Sono confermate debolezze di privacy e custodia locale. Nessun bypass Firestore, escalation o XSS è emerso nelle prove effettuate. CSP e bridge, push e cache persistente richiedono ulteriore verifica mirata.
2. **Isolamento?** Adeguato nelle prove delle Rules per proprietario, estraneo e anonimo. Richiede distribuzione corretta delle Rules e una verifica separata del residuo browser multi-scheda.
3. **Firebase?** Uso coerente con BYOF personale e Auth gestita dall'SDK. L'archivio completo in listener e il restore per gruppi sono le aree con maggiore costo e rischio.
4. **Dati locali?** Buona integrità transazionale. La riservatezza dipende dal profilo browser e dalle sue protezioni. Il blocco dell'interfaccia ha un perimetro più ristretto della cifratura.
5. **Perdita o corruzione?** Confermati input CSV accettati con significato ambiguo e un errore aggregato estremo. Ripristino parziale e perdita di una scrittura pendente dopo la chiusura sono rischi con condizioni specifiche.
6. **Colli di bottiglia?** Sì. Bundle iniziale, rendering di Uscite e import grandi. Anche la rivalidazione Firestore cresce con l'archivio.
7. **Smartphone?** Nel profilo simulato rete lenta e storico grande producono ritardi percepibili. Per stabilire la qualità su Android di fascia media serve una misura fisica.
8. **Prima di pubblicare?** Correggere consenso AI e import CSV prima di ampliare la distribuzione. Verificare un ripristino interrotto prima di promuovere la sostituzione Firestore come sicura per archivi importanti.
9. **Priorità?** Dati inviati all'AI, esattezza/preflight CSV e recuperabilità del ripristino. Subito dopo, avvio mobile e Uscite.
10. **Qualità tecnica?** Buone basi di dominio, isolamento e test. I rischi maggiori sono ai confini tra dispositivo, operazioni asincrone e servizi opzionali. Il core ha copertura utile per correggerli in modo incrementale.

| Area | Valutazione | Motivo |
| --- | ---: | --- |
| Sicurezza | **7/10** | Rules ben delimitate e validate in emulazione. Consenso AI, dati residui e difese browser/bridge riducono la valutazione. |
| Affidabilità | **7/10** | Transazioni Standard, revisioni, conferme e test robusti. Ripristino remoto parziale e tre rilievi di integrità aperti. |
| Performance | **6/10** | Dettagli virtualizzati e aggregazioni ragionevoli. Avvio mobile lento in laboratorio, Uscite costosa a volumi elevati e parsing Firestore dell'intero snapshot. |
