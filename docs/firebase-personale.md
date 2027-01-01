# Configurare il proprio Firebase

Nummo usa il tuo progetto Firebase. La configurazione web è pubblica: protegge i dati
la combinazione UID + Security Rules, non la segretezza di `apiKey`. Non inserire mai
chiavi di servizio, client secret o credenziali Admin in `.env` del frontend.

## Parte 1 — Per chi usa l'app: collegare il tuo Firebase

Il sito pubblicato non contiene un progetto Firebase. Scegliendo Avanzata si apre "Collega il tuo Firebase"; dopo il
collegamento compare "Accedi con Google", con "Cambia progetto Firebase". La pagina dell'app ripete questi passaggi, con i pulsanti per copiare i
valori. Nell’APK con supporto al collegamento personale si segue la stessa procedura. Le versioni precedenti richiedono un aggiornamento o l’uso in Chrome. I nomi della Console sono in italiano, tra parentesi in inglese (la Console può essere nell'una o nell'altra lingua).

**Hai già configurato tutto?** Copia `firebaseConfig` da ingranaggio → Impostazioni progetto → Le tue app, incollalo in fondo
alla pagina, premi "Collega" e accedi con lo stesso account Google. Solo al primo uso da un nuovo indirizzo o dall'app Android
controlla anche il passaggio 3.

Per [ospitare un gruppo sincronizzato](funzionalita.md#gruppi-sincronizzati) aggiorna le Rules del tuo progetto prima di creare il gruppo e autorizza i domini e i client Android usati dai partecipanti. Non modificare `config/owner` per gli invitati. L’accesso Google degli invitati, le letture e le scritture del gruppo usano il progetto di chi ospita. Gli invitati possono restare in Standard. Per [trasferire la proprietà](funzionalita.md#trasferimento-di-proprietà) occorrono le Rules aggiornate su entrambi i progetti. Il destinatario deve usare lo stesso account Google quando accede come invitato e quando apre il suo archivio personale. Prima di dismettere il vecchio progetto verifica la copia e l’accesso dei partecipanti.

**È la prima volta?** Servono un account Google e circa 10 minuti; basta il piano gratuito di Firebase ("Spark"), senza carta
di credito. Le spese della modalità Standard restano sul dispositivo: dopo il collegamento si portano nel proprio Firebase da
Archiviazione e backup → "Dal dispositivo a Firebase".

1. **Crea il progetto.** "Crea un progetto" (Create a project), un nome qualsiasi; Google Analytics non serve.
2. **Attiva l'accesso con Google.** Authentication → "Inizia" (Get started) → scheda "Metodo di accesso" (Sign-in method) →
   Google, attivato, con la tua email come email di assistenza → "Salva".
3. **Autorizza l'indirizzo del sito.** Authentication → scheda "Impostazioni" (Settings) → "Domini autorizzati" (Authorized
   domains) → "Aggiungi dominio": l'indirizzo mostrato dalla pagina (per il sito pubblicato `nummo-6b6e2.web.app`).
   *Perché:* il sito sta su un altro progetto, ma i dati vanno nel tuo, che accetta l'accesso con Google solo dai domini che
   autorizzi (di base `localhost` e i domini `firebaseapp.com`/`web.app` del tuo progetto). Senza, l'accesso si ferma con
   "Questo indirizzo non è tra i domini autorizzati del progetto Firebase" (`auth/unauthorized-domain`). Autorizzarlo vuol
   dire fidarsi della versione di Nummo pubblicata a quell'indirizzo.
   Nell’app Android aggiornata il passaggio 3 mostra l’ID client OAuth web pubblico dell’APK. In Authentication → Metodo di accesso → Google apri "Safelist client IDs from external projects", aggiungi l’ID mostrato da Nummo e salva. Il login nativo usa il token Google sul dispositivo per autenticarsi direttamente nel progetto collegato. Per usare anche il browser autorizza il dominio del sito come sopra. [Guida Firebase](https://support.google.com/firebase/answer/6401008).
4. **Crea il database.** Firestore Database → "Crea database" (Create database), località in Europa (non si cambia dopo),
   **modalità di produzione** (production mode), non di prova.
5. **Pubblica le regole di Nummo.** Scheda "Regole" (Rules): cancella tutto, incolla le regole ("Copia le regole" nella pagina)
   e "Pubblica" (Publish). Le regole riservano l’archivio personale al proprietario e validano i dati.
6. **Registra l'app web e copia la configurazione.** Icona `</>` (Web), un nome qualsiasi, "Configura anche Firebase Hosting"
   **non** spuntato, "Registra app". Copia tutto il blocco `const firebaseConfig = {…}` e incollalo nel campo in fondo alla pagina.
   *Perché:* dice a Nummo qual è il tuo progetto; non è una password, i dati li proteggono l'accesso Google e le regole.
   Se hai chiuso la finestra: ingranaggio → Impostazioni progetto (Project settings) → Le tue app (Your apps).

Poi "Collega": la pagina si ricarica sul tuo progetto e chiede di accedere con Google. Compare **"Ultimo passaggio"**, perché
nessuno può nominarsi proprietario dall'app (lo impediscono le regole): in Firestore Database → "Dati" (Data) → "Avvia
raccolta" (Start collection) crea la raccolta `config`, il documento con ID **scritto a mano** `owner` (non "ID automatico")
e un campo `uid` di tipo **string** con l'UID mostrato dalla pagina (tutti i valori hanno "Copia"), poi "Salva" e, nell'app,
"Controlla di nuovo". Errori frequenti: ID documento automatico, tipo del campo diverso da string, spazi nel valore.

Il collegamento vale **solo per quel browser o quella app**: su un’altra installazione va ripetuto, autorizzando il client Android se necessario e incollando la configurazione. In "Archiviazione e backup" il progetto appare come "Progetto collegato", con
"Scollega progetto" (esce, dimentica la configurazione e torna a "Collega il tuo Firebase"; i dati restano nel tuo progetto).

### Dettagli tecnici del collegamento

- Si leggono solo `apiKey`, `authDomain`, `projectId`, `appId` (validati; le altre chiavi del blocco sono ignorate), salvati in
  `nummo.firebaseConfig.v1` e mai inviati altrove; la pagina si ricarica perché l'SDK si inizializza una volta per pagina (un
  account connesso esce prima). "Copia le regole" copia `public/firestore.rules`, identica a `firestore.rules` (lo impongono i test).
- "Ultimo passaggio" compare finché `config/owner` manca o le regole non sono pubblicate; l'app non scrive mai il proprietario.
- Vincoli: solo build `cloud` con progetti reali; nella demo locale (`emulator`) solo progetti `demo-`, con un emulatore senza
  `singleProjectMode`; non disponibile in `hybrid`. Le notifiche push restano indipendenti da Firebase.

## Parte 2 — Per chi installa Nummo (sviluppatori)

### Prova senza servizi cloud

Servono Node conforme a `package.json`, npm e Java 25 o successivo per gli emulatori della CLI Firebase 16.
Gli script npm degli emulatori e di hybrid usano `~/.local/share/nummo/java-25/bin/java` se presente, altrimenti il Java del PATH.
Su Windows la cartella può essere una giunzione al Java 25 di Android Studio (`C:\Program Files\Android\Android Studio\jbr`), e `script-shell` di npm deve puntare a Git Bash.
La scelta vale solo per questi processi e non cambia la versione usata per la build Android.

```sh
npm ci
npm run emulators           # terminale 1: Auth 9099, Firestore 8180, UI 4000
npm run emulators:seed      # terminale 2, dopo l’avvio: autorizza demo-owner
npm run dev:demo                # modalità emulator (demo)
```

Seleziona il proprietario demo; l'estraneo deve ricevere accesso negato. Ogni riavvio
senza export/import perde i dati dell'emulatore: esportali prima se servono. Il seed
incluso contiene account dimostrativi, non dati reali. Le porte restano su loopback.
Non avviare due suite sulle stesse porte; per porte alternative vedi [Porte occupate nei test](#porte-occupate-nei-test).

### Installazione personale

Questi sono passaggi manuali, da eseguire nel proprio progetto.

1. Scegli/crea il tuo progetto nella Console Firebase. Registra un'app **Web** e
   abilita **Authentication → Google**, con email di supporto e impostazioni OAuth
   richieste dalla Console. Autorizza esplicitamente il dominio dell'app e `localhost`
   per lo sviluppo. `authDomain` deve essere quello del progetto/configurazione OAuth.
2. Crea **Cloud Firestore (default), Standard edition**, scegliendo consapevolmente la
   regione. Parti in modalità production/deny-all, non test mode. Non servono Cloud
   Functions, Google Sheets API, service account scaricati o Blaze per questa
   architettura. Rimangono [quote e limiti Firestore](https://firebase.google.com/docs/firestore/quotas):
   controllali nella Console; nessuna promessa di uso illimitato gratuito.
3. Variabili (da `.env.example`, **solo se i file non esistono già**): le quattro
   `EXPO_PUBLIC_FIREBASE_API_KEY`, `AUTH_DOMAIN`, `PROJECT_ID`, `APP_ID`.
   - Sviluppo: in `.env.local`. Usate solo da `dev`.
   - Produzione: non servono. `build:cloud` le ignora, anche se presenti in `.env.production.local` o nella shell, e si
     ferma se ne trova i valori nel bundle. In `.env.production.local` (ignorato da Git) imposta `NUMMO_HOSTING_PROJECT`,
     il progetto su cui pubblicare. `build:cloud` **non legge** `.env.local`, imposta da sé la modalità `cloud` e si ferma se la stessa variabile ha valori
     diversi nel file e nella shell. Expo in sviluppo non carica mai `.env.production.local`.
   - Nessun file deve contenere `EXPO_PUBLIC_NUMMO_BACKEND` o endpoint `*_EMULATOR`: scelgono l'ambiente
     i comandi npm, e `npm run dev*` si ferma se li trova.
   Dopo ogni cambio di progetto va rieseguita la build/riavviato Expo.
4. Collega il progetto dall'app (Parte 1) e accedi con Google per creare l'utente Authentication. Anche con regole deny-all il
   login può riuscire: i dati resteranno negati. Copia l'UID esatto da Authentication
   → Utenti (non email, non Google subject ID).
5. Nella Console Firestore crea `config/owner`, unico campo stringa `uid` con quell'UID.
   È un'operazione amministrativa; l'app non può nominare il proprietario. Trasferire
   qui l'eventuale vecchio `ALLOWED_UID`, senza affidarsi a una variabile del client.
6. Revisiona e pubblica manualmente **solo** `firestore.rules` nel tuo progetto.
   Le regole incluse
   negano estranei, accessi incrociati e autopromozione e validano i dati.
7. Costruisci con `npm run build:cloud` (si interrompe con configurazione mista, progetto
   Firebase o endpoint emulatore nel bundle), prova in locale con `npm run preview:cloud` (usa il progetto
   reale, `localhost` deve essere tra i domini autorizzati). Mai pubblicare `dist-demo/` (build demo di `check`).
   Hosting: vedi "Pubblicazione su Firebase Hosting" sotto.
   Verifica nel tuo ambiente login/logout, secondo account rifiutato, una spesa
   confermata, reload e lettura su una seconda sessione prima di migrare lo storico.

Il repository non contiene `.firebaserc`: nessun progetto Firebase è preimpostato e la CLI
richiede sempre `--project ID_PROGETTO` esplicito (`deploy:hosting` lo ricava da
`NUMMO_HOSTING_PROJECT` o, nei file precedenti, da `EXPO_PUBLIC_FIREBASE_PROJECT_ID`). Un `.firebaserc` locale è ignorato da Git.

Il sito non ha un progetto predefinito: anche chi lo pubblica collega il proprio dall'app (Parte 1), una volta per
ogni browser o app. Database, regole e
`config/owner` restano passaggi manuali nella Console: il client non richiede credenziali amministrative.

### Mantenere il login reale con Firestore locale

Il progetto personale esistente e `.env.local` (le 4 variabili `EXPO_PUBLIC_FIREBASE_*`)
restano validi. Per avviare tutto lo sviluppo hybrid:

```sh
npm run dev
```

Il runner legge la configurazione sviluppo con il parser incluso in Expo, impone
Auth reale/Firestore locale e usa lo stesso ID progetto per entrambi. Se Firestore
è spento, lo avvia con `firebase.json` e importa `emulator-data/`. Se è acceso, verifica
il locator Hub del progetto, il PID, l'endpoint registrato e una risposta REST di
Firestore prima di riutilizzarlo. Una porta occupata da un servizio sconosciuto o
da un altro progetto blocca l'avvio senza toccare quel processo. Expo parte solo dopo
la readiness (timeout complessivo 90 s). Non servono alias `.firebaserc` o login CLI.

Al primo uso configura una volta `config/owner` **nel solo emulatore**, da un secondo
terminale: `npm run emulators:seed:owner -- ID_PROGETTO UID_PROPRIETARIO`.
Il proprietario cloud non viene copiato e il runner non sceglie un UID. Con l'override
di porta imposta anche `FIRESTORE_PORT` per il seed. `config/owner` persiste insieme ai dati.

**Arresto e dati:** Ctrl+C una volta, oppure chiudere il terminale, e attendere il messaggio "dati salvati".
Il runner ferma solo i propri figli, lascia intatti gli emulatori preesistenti e
ne delega l'export al loro gestore. Per il proprio Firestore esporta in staging
`.firebase/hybrid-*/export`, poi aggiorna `emulator-data/` solo dopo conferma di successo;
il precedente archivio resta in `.firebase/hybrid-*/previous`. Queste cartelle sono
ignorate da Git e contengono dati personali. Nessuna pulizia automatica dei backup.

La chiusura del terminale (SIGHUP) segue lo stesso arresto di Ctrl+C. Spegnimento, `kill -9`
e crash fermano anche l'emulatore senza export: per questo il runner salva ogni 2 minuti
un'istantanea completa in `.firebase/hybrid-*/autosave`, sostituita solo da una nuova riuscita.
Il lock `.firebase/hybrid.lock` registra PID, cartella della sessione e ora d’avvio. Se al
successivo avvio il PID non è più attivo, il runner promuove in `emulator-data/` l'export
finale della sessione o, in sua assenza, l'ultimo salvataggio automatico, conserva l'archivio
sostituito in `previous` e sposta il lock nella cartella della sessione (`hybrid.lock.stale`).
Se la sessione non ha salvato nulla, `emulator-data/` resta com'era. Le modifiche successive
all'ultimo salvataggio non sono recuperabili.
Restano al controllo manuale una sessione ancora attiva, un lock illeggibile o senza cartella,
una cartella `previous` già presente e un archivio invalido: il messaggio indica cosa controllare.
In quel caso confronta `export`, `autosave` e `previous` della sessione con `emulator-data/`,
recupera il backup appropriato e sposta il lock nella cartella della sessione.
Se un `npm run dev` trova ancora attivo l'emulatore di una sessione terminata, lo riutilizza e
avvisa che nessuno ne salverà i dati: esportali a mano prima di fermarlo.
La configurazione temporanea `.nummo-hybrid-<PID>.json` viene rimossa all’arresto. Se la sessione termina senza pulizia, il successivo avvio gestito rimuove i file con PID non più attivo.
Un archivio non vuoto ma invalido non viene reinizializzato.

L'override `EXPO_PUBLIC_FIRESTORE_EMULATOR` deve essere `localhost:porta` o
`127.0.0.1:porta`, solo nella shell; le altre porte restano quelle di `firebase.json`.
`npm run check:hybrid` rimane un controllo TCP manuale (1,5 s), non certifica progetto,
proprietario o Rules. `npm run emulators:personal -- --project ID_PROGETTO` e
`emulators:real` restano disponibili per gestire il database separatamente.
Per provare gli inviti con `npm run dev`, apri Uscite → Condivise in Avanzata come proprietario. Crea un gruppo con “Sincronizzato” acceso, apri Partecipanti, crea il link di invito e copialo. In un secondo profilo dello stesso browser apri lo stesso indirizzo locale in Standard e partecipa con un altro account Google. Approva dal primo profilo. Gli inviti hybrid valgono solo per quel progetto di sviluppo. Google è reale, Firestore è locale. Il cambio host richiede due progetti e si prova con gli emulatori demo.

Non avviare Auth Emulator in hybrid; non esporre porte in rete. Se Firestore cade
dopo l'avvio, l'avviso UI dopo 10 s resta informativo, senza reinviare le spese.

### Porte occupate nei test

Lascia attivi gli emulatori dell'utente. Per una prova isolata crea una config temporanea nella radice, passa `--config` e un progetto demo esplicito. Imposta `AUTH_PORT` e `FIRESTORE_PORT` per suite e seed, `EXPO_PUBLIC_AUTH_EMULATOR` e `EXPO_PUBLIC_FIRESTORE_EMULATOR` per la demo web. Elimina a fine prova soltanto la config temporanea che hai creato.

### Offline e dispositivi

Per un dispositivo fidato puoi aggiungere:

```dotenv
EXPO_PUBLIC_FIRESTORE_CACHE=persistent
```

È la cache nativa dell'SDK Firestore, con supporto a più schede. Senza questa opzione la cache è in memoria.
"In attesa di invio" indica che il server deve ancora confermare. Tieni aperta Nummo fino alla conferma.
Durante l'attesa l'app chiede al browser di avvisarti se stai per chiudere o ricaricare. L'arresto del processo
su mobile può saltare l'avviso e perdere la coda in memoria: per l'app Android conviene la cache su disco.
`build:cloud` avvisa quando l'opzione manca.
La cache su disco contiene dati personali. "Esci" attende le scritture pendenti, termina Firestore e avvia la pulizia.
Se una connessione IndexedDB resta aperta, dopo cinque secondi l’app si riavvia e mostra un avviso. Chiudi le altre
schede di Nummo, poi accedi ed esci di nuovo per rimuovere la copia. Non cancellare dati del sito mentre ci sono
scritture pendenti. Browser privati, storage bloccato e browser non supportati richiedono prova
specifica; la persistenza non è garantita in questi casi.

Il service worker cerca sempre prima la pagina in rete, così un rilascio si vede subito. Se la rete manca, o non risponde entro
quattro secondi, apre l'ultima versione completa conservata in Cache API (`nummo-app-v1`: pagina, bundle, font e icone, mai dati).
La pagina si scrive per ultima: un download interrotto lascia intera la versione precedente. Il codice di Avanzata si conserva
quando viene usato. La pagina offline compare solo se nessuna versione è stata conservata, quindi serve una prima apertura con la rete.
In Avanzata le spese già viste si leggono offline solo con `EXPO_PUBLIC_FIRESTORE_CACHE=persistent`.
Per ripetere il confronto con dati fittizi, esegui `npm run build:demo` e `node tests/audit/emulator.mjs --browser-reload`.
Chromium chiude il documento con una scrittura pendente e riapre lo stesso profilo. La cache in memoria perde la scrittura.
Con IndexedDB attivo il server la conferma dopo la riapertura.

### Backup e passaggio dai vecchi dati

Da "Archiviazione e backup" (menu account) puoi esportare e importare i dati:

- **Esporta transazioni (CSV)**: tabella per consultare e analizzare le spese, una riga per ogni occorrenza fino a oggi
  (un abbonamento compare una volta per rinnovo, al prezzo di quel rinnovo). Colonne: Data, Descrizione, Categoria,
  Importo, Valuta, Ricorrenza, Fondo, Esercente. UTF-8 con BOM, separatore `;` e virgola decimale (formato italiano); se il foglio è in
  un'altra lingua, importa il file scegliendo `;` come separatore. I testi che iniziano con `=`, `+`, `-`, `@` hanno un
  apostrofo iniziale contro le formule. Il CSV serve per consultare i movimenti o importarli come spese singole. Per recuperare l’intero archivio usa il JSON.
- **Scarica backup (JSON)**: spese e abbonamenti con prezzi programmati, categorie, fondi e movimenti, liste, esercenti, template,
  dati degli scontrini (senza foto) e budget generale storico. Conserva gli ID ed esclude UID, progetto e altri dati dell'account. Il file ha formato e versione (`nummo-backup`, `version`). È l'unico formato di ripristino.

**Importa backup (JSON)** legge file fino a 64 MB (circa 100.000 spese), valida ogni elemento (un solo errore rifiuta l'intero file), confronta
il contenuto con i dati salvati sul server e mostra un riepilogo: elementi nel backup, da aggiungere, già presenti e
identici, conflitti. "Unisci ai dati esistenti" aggiunge soltanto ciò che manca; una categoria con lo stesso nome di una già salvata
diventa quella salvata, con la sua icona. Un conflitto (stesso ID con contenuto diverso, fondo omonimo o budget generale diverso) blocca l'unione prima di qualsiasi scrittura.
Con "Sostituisci tutti i dati" in Avanzata scarica la copia di recupero JSON, poi seleziona il file salvato per verificarlo.
All’avvio della sostituzione Nummo controlla che l’archivio coincida ancora con la copia. I gruppi vengono confermati uno alla volta.
Se la sostituzione si interrompe, puoi ripeterla dal file sorgente o ripristinare la prima copia di recupero.
Durante l’operazione evita modifiche da altre sessioni. Conserva entrambi i file fuori dalla cartella del sito.

**Importa transazioni (CSV)** controlla il formato prima di mostrare l’anteprima. Una cella con virgolette malformate
blocca l’importazione. Un importo invalido esclude la sua riga e indica dove correggerlo.
Le righe con data, importo e descrizione di un pagamento già in archivio restano fuori, rinnovi compresi. L’anteprima le conta e ne mostra
alcune: attiva "Aggiungi anche…" se sono acquisti distinti. Le spese importate e poi modificate restano come sono.

### Pubblicazione su Firebase Hosting

`firebase.json` contiene la sezione `hosting` (cartella `dist/`); `npm run deploy:hosting` ricostruisce con
`build:cloud` e pubblica **solo Hosting** sul progetto indicato da `NUMMO_HOSTING_PROJECT`.
Rules e Firestore si pubblicano a parte e solo a mano (`firebase deploy --only firestore:rules --project ID`).
Non usare `firebase deploy` senza `--only`: includerebbe anche le Rules.

Prima pubblicazione (manuale, richiede autorizzazione):

1. Prerequisiti già descritti sopra: Google attivo, `config/owner` creato, Rules pubblicate, `.env.production.local` con
   `NUMMO_HOSTING_PROJECT`. Console → Hosting → "Inizia" se il sito non esiste (nessuna fatturazione richiesta dal piano base).
2. `npx firebase login` (una volta, su questa macchina).
3. `npm run deploy:hosting -- --dry-run`: build e verifiche, stampa progetto e comando, non pubblica. Controlla che il
   progetto sia quello atteso.
4. `npm run deploy:hosting -- --channel anteprima`: pubblica su un URL temporaneo `...--anteprima-xxxx.web.app` (scade in 7
   giorni, il sito live resta vuoto/invariato). Provalo da PC e da Android (login, secondo account rifiutato, nuova spesa,
   ricarica). I domini `*.web.app` e `*.firebaseapp.com` del progetto sono autorizzati di default; per gli URL dei canali di
   anteprima e per un dominio personalizzato verifica Authentication → Impostazioni → Domini autorizzati.
5. Solo dopo l'esito positivo: `npm run deploy:hosting` per il sito live (`https://ID.web.app`).
6. Su Android (Chrome): menu ⋮ → "Installa app" / "Aggiungi a schermata Home" e riprova il login dall'app installata.

Sviluppo e pubblicazione restano separati: `npm run dev:demo`/`dev` non usano `dist/` né Hosting. L'emulatore Hosting non
è parte del flusso; per provare localmente la build di produzione usa `npm run preview:cloud`.

Ogni indirizzo sconosciuto apre l'app, tranne sotto `_expo`, `fonts` e `icons`: lì un file mancante dà 404 senza cache. Durante un
rilascio i nuovi file possono mancare per alcuni secondi. Con la riscrittura generale il browser riceveva `index.html` al posto del
JavaScript e lo conservava per un anno. Una nuova cartella con `max-age` va esclusa anche dalla riscrittura.

La CSP di Hosting parte da `default-src 'none'`. Gli script della pagina arrivano dall'origine del sito e dagli host Google
usati dal login. I due script incorporati di avvio e pagina offline sono autorizzati per hash. Quando cambiano, aggiornare
gli hash in `firebase.json` e ripetere `npm test`. React Native Web genera stili inline. I frame HTTPS consentono i domini
Auth scelti in BYOF, e le connessioni HTTPS consentono anche i servizi push configurati sul proprio dominio.

`NUMMO_AUDIT_CSP=1 NUMMO_AUDIT_SPLIT=1 node tests/audit/browser.mjs dist-demo 1` applica gli header di Hosting su
loopback e prova Standard, il caricamento di Avanzata e la pagina offline. Per il collaudo prima della pubblicazione,
usare un'anteprima con un progetto di prova e verificare popup Google, analisi di uno scontrino fittizio con il fornitore
scelto e notifiche di prova. Controllare la console per eventuali violazioni CSP.

Login Google sui browser mobili: l'app usa il popup (`signInWithPopup`) avviato direttamente dal tocco, quindi i blocchi popup
sono evitati; se il browser lo blocca compare un messaggio. Possibili limiti non verificati su dispositivo: browser integrati
in altre app (Google rifiuta il login in alcune WebView), Safari iOS con prevenzione del tracciamento e app installata iOS.
Gruppi sincronizzati dalla schermata Home di iPhone e iPad: la finestra di Google può non restituire l'esito. Se il progetto di chi
ospita è quello che pubblica il sito, `roomSignIn.ts` usa il reindirizzamento, con le pagine `/__/auth/` sullo stesso indirizzo
(il service worker non le tocca). Serve una volta sola, in Google Cloud Console → API e servizi → Credenziali → client OAuth web
"Web client (auto created by Google Service)", aggiungere agli "URI di reindirizzamento autorizzati"
`https://nummo-6b6e2.web.app/__/auth/handler`, lasciando quello già presente. Senza, Google mostra `redirect_uri_mismatch`.
Con il progetto di un altro host resta la finestra, con un limite di attesa di 3 minuti: iOS separa la memoria dei due siti e il
reindirizzamento non funzionerebbe. [Guida Firebase](https://firebase.google.com/docs/auth/web/redirect-best-practices).
Il sito non invia `Cross-Origin-Opener-Policy` (renderebbe inaffidabile il popup): non aggiungerlo.
