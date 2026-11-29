# Architettura e contratti dei dati

## Modalità e sessione

- Standard usa `localStore.ts` e IndexedDB `nummo-local`, con transazioni atomiche, revisioni e aggiornamenti tra schede via BroadcastChannel. Richiede la persistenza del browser quando ci sono dati, con tentativi distanziati di 30 giorni. La UI mostra lo stato senza promettere protezione assoluta. Le scritture usano durabilità `strict`.
- Avanzata usa `firestoreStore.ts` con accesso Google e autorizzazione dell'unico UID registrato in `config/owner`, creato amministrativamente. I dati stanno sotto `users/{uid}`. L'indizio di sessione serve all'avvio e alle preconnessioni. L'accesso attende sempre Auth. Un `permission-denied` dalla lettura server del proprietario attiva la schermata dedicata. Offline e altri errori seguono il normale flusso di avvio.
- Cache Firestore in memoria di base, persistente con `EXPO_PUBLIC_FIRESTORE_CACHE=persistent`. All'uscita attendere le scritture pendenti, terminare Firestore e tentare di liberare la cache persistente prima del ricaricamento. Una seconda scheda può trattenere la cache fino a un’uscita successiva. La scelta della modalità viene dimenticata dopo l'uscita riuscita. Il collegamento BYOF e la procedura di configurazione sono in [Firebase personale](firebase-personale.md).
- Il trasferimento esplicito tra modalità passa da `ModeTransfer` e usa l'unione. In Avanzata l'avvio attende spese, categorie utilizzabili e fondi, indipendentemente dai movimenti. Il limite della copertura libera la navigazione, mentre il modulo rimane montato e inerte finché i dati necessari sono pronti. Una collezione vuota può richiedere il server a freddo.

## Scritture e sincronizzazione

- Conservare UUID e contenuto del tentativo in caso di conferma incerta. Verificare per ID in lettura prima di riprovare. Revisioni, conflitti e copie di recupero restano visibili. In Avanzata `hasPendingWrites` indica coda e `fromCache` provenienza. Nessuno dei due attesta successo o disponibilità della rete.
- Per una nuova spesa presente nella copia del dispositivo, `useRemoteExpenses` può liberare il modulo con esito `queued`: subito quando offline, altrimenti dopo il tempo di attesa definito in `submission.ts`. Mostrare «In attesa di invio» fino alla conferma e conservare una copia recuperabile se rifiutata. Modifiche, eliminazioni e altre transazioni richiedono il server.
- Separare gli errori dei listener da quelli delle operazioni. Solo un nuovo esito utile dello stesso listener cancella il suo errore. Il seed automatico delle categorie attende un archivio vuoto confermato e aggiunge soltanto valori mancanti.
- Aggiungere migrazioni IndexedDB in coda a `localMigrations`. Dentro una transazione attendere soltanto `LocalTx`. Le rappresentazioni locali sono di dominio. Firestore usa campi compatti dove necessario per le Rules, che vanno aggiornate insieme a decoder, policy e copia pubblica. Verificare limite delle espressioni con record al caso peggiore e compatibilità RE2 delle regex. L'emulatore RE2J può accettare ripetizioni annidate che il servizio rifiuta.

## Backup, compatibilità e privacy

- Backup completo JSON manuale dalla pagina Archiviazione e backup. In Avanzata leggere dal server. Escludere UID, progetto, revisioni, timestamp di sincronizzazione, indici interni e chiavi. Dati ordinati deterministicamente, salvo `exported_at`. Variazioni incompatibili richiedono una nuova `backupVersion` e lettori dei formati ammessi. Il formato corrente è v12 (scontrini); v11 comprende template. Le [fixture](testing/README.md) usano dati fittizi.
- Import JSON e CSV fino a 64 MB (circa 100.000 spese) e CSV fino a 100.000 righe: il limite protegge da file sbagliati, non dalla dimensione dell'archivio. Il vecchio limite di 5 MB rifiutava backup di Nummo oltre circa 8.000 spese.
- Validare file e dati della destinazione prima di scrivere. I gruppi devono essere ripetibili. Saltare gli elementi identici. La sostituzione richiede conferma ed elimina le sole differenze. L'atomicità è per transazione o gruppo. Prima di cancellare proporre un backup manuale. Conservare il file originale.
- CSV con intestazioni italiane, BOM, separatore punto e virgola e virgola decimale. Export per occorrenza fino a oggi, testi quotati e formule neutralizzate con apostrofo. Mantenere la compatibilità del parser con il formato documentato.
- Preservare chiavi locali e compatibilità dei record. Le preferenze per archivio usano l'UID o `local`. Le chiavi AI BYOK sono solo locali e separate per destinazione. Nessuna integrazione di backup Drive, migrazione automatica da Sheets o archivio alternativo. L'applicazione mostra la propria pagina offline quando manca il bundle; cache dati, bootstrap Auth e avvio a freddo sono verifiche distinte.

## Blocco dell'app

- `platformLock.ts` usa WebAuthn con autenticatore di piattaforma, verifica utente richiesta e flag UP+UV. Nella WebView Android il ponte nativo usa `BiometricPrompt`. Il blocco protegge l’accesso dall’interfaccia. L'archivio rimane leggibile da chi controlla il profilo del browser. Provare WebAuthn su localhost o HTTPS.
- Il blocco si applica all'avvio e al ritorno secondo il ritardo configurato, anche da bfcache. Il portale del blocco rende la radice inerte e intercetta la navigazione. Una richiesta automatica per blocco, poi «Sblocca».
- Recupero in Avanzata con sessione tramite uscita riuscita e nuovo accesso Google. In Standard all'attivazione serve un PIN di Nummo a 6 cifre. Salvare soltanto sale e hash PBKDF2-SHA-256 in `nummo.appLock.v1` e mantenere compatibili i blocchi preesistenti senza PIN. Il ripristino delle preferenze riporta il ritardo al predefinito e conserva il blocco.
