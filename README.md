# Nummo

Gestionale personale di spese per il web. Registri le spese, le organizzi per categoria,
gestisci abbonamenti e ricorrenze e guardi l'andamento nella pagina Analisi.

> **English.** Nummo is a personal expense tracker for the web (Expo / React Native Web, TypeScript), with an Android
> app that wraps the published site. **Standard** mode keeps data in the browser (IndexedDB, no account); **Advanced**
> mode stores it in *your own* Firebase project (Google sign-in, Firestore Rules that admit only the owner's UID). The
> interface is available in Italian and English; the documentation is in Italian. Setup: [Installazione](#installazione)
> (steps 1–5). Licence: [AGPL-3.0](LICENSE). Security reports: [SECURITY.md](SECURITY.md).

## Due modalità: Standard e Avanzata

Alla prima apertura Nummo chiede dove salvare i dati. La scelta resta in questo browser e si cambia da
**menu → Archiviazione e backup → Cambia modalità**.

| | **Standard** (consigliata) | **Avanzata** (Firebase BYOF) |
| --- | --- | --- |
| Per chi | Chi vuole usare subito l'app | Chi ha, o vuole creare, un proprio progetto Firebase |
| Account | **Nessuno**: si entra senza accesso | Account Google del proprietario del progetto |
| Dove sono i dati | Nel browser del dispositivo (IndexedDB) | In Cloud Firestore, nel tuo progetto |
| Senza rete | Tutto funziona (con l'app già aperta) | Lettura dalla cache e nuove spese «In attesa di invio»; modifiche e backup richiedono la rete |
| Più dispositivi | **No**: ogni dispositivo ha il suo archivio | Sì, sincronizzazione di Firestore |
| Copia di sicurezza | File JSON esportato a mano, con promemoria facoltativo | File JSON (Firestore non è un backup) |
| Configurazione | Nessuna per l'utente | Progetto Firebase, regole e proprietario (sotto) |

Le due modalità hanno **archivi separati**. Cambiare modalità non copia, non sposta e non cancella nulla: i dati
dell'altra modalità restano dove sono e si ritrovano tornando indietro. Per portarli dall'una all'altra, in modalità
Avanzata (l'unica che raggiunge entrambi gli archivi): **menu → Archiviazione e backup → Dal dispositivo a Firebase**
oppure **Da Firebase al dispositivo**. Si aggiunge solo ciò che manca, con un riepilogo prima di scrivere; le
categorie con lo stesso nome (per esempio le cinque predefinite) diventano una sola. Resta possibile anche esportare un
backup JSON e importarlo dopo il cambio. Nummo **non è un servizio**: non esiste un server centrale né un database
condiviso, in nessuna delle due modalità.

### Usare Nummo senza account (Standard)

1. Apri l'app e scegli **Standard → Inizia subito**. Non servono registrazione, accesso o Firebase.
2. Al primo avvio vengono create cinque categorie predefinite; da lì registri spese, abbonamenti, fondi e liste.
3. Proteggi i dati: **menu → Archiviazione e backup → Scarica backup (JSON)** e conserva il file fuori dal browser
   (per esempio su Google Drive: Nummo non si collega a Drive, il file lo salvi tu).
   Il **promemoria backup** (menu → Notifiche) te lo ricorda quando i dati sono cambiati.

**I dati esistono solo su quel dispositivo e in quel browser.** Si perdono se cancelli i dati del sito o la cronologia
con «cookie e dati dei siti», se disinstalli l'app installata o reimposti il dispositivo, se usi la navigazione privata
(l'archivio sparisce alla chiusura, o non è disponibile affatto) e, su alcuni browser, se lo spazio si esaurisce o il
sito non viene aperto per molto tempo (Safari elimina i dati dei siti non usati da alcune settimane, salvo app
aggiunta alla schermata Home). Un altro browser o un altro profilo sullo stesso dispositivo è un archivio diverso.
Nummo chiede al browser di rendere l'archivio persistente (una volta che contiene dati, al massimo ogni 30 giorni;
alcuni browser, come Firefox, mostrano una richiesta). **Archiviazione e backup** mostra l'esito:
«Archivio locale protetto», «Protezione aggiuntiva non attiva» o «Protezione non disponibile». È una richiesta, non una
garanzia, e non sostituisce un backup.

**Elimina tutte le spese** (Archiviazione e backup, entrambe le modalità): elimina tutte le spese e gli abbonamenti, dopo una conferma
che propone di scaricare prima un backup completo (JSON; mai in automatico); categorie, fondi, movimenti, liste, template ed esercenti
restano.

**Recupero**: su un dispositivo nuovo o svuotato scegli Standard, poi **Archiviazione e backup → Importa backup (JSON)**. Senza un backup i dati persi non sono recuperabili: nessuno ne ha una copia.

### Notifiche

Dal menu account, **Notifiche** (sotto Impostazioni). Nummo usa **solo le notifiche di sistema**: non mostra avvisi
dentro l'app.

- **Notifiche di sistema** (Web Push, anche **ad app chiusa**): si attivano per dispositivo con «Attiva notifiche di
  sistema», che chiede il permesso del browser. Richiedono un piccolo servizio di invio (consigliato Cloudflare Workers,
  piano gratuito) e le variabili `EXPO_PUBLIC_NUMMO_PUSH_URL`/`EXPO_PUBLIC_NUMMO_PUSH_KEY`: configurazione, privacy,
  compatibilità (iPhone solo con Nummo nella schermata Home) e prove in [docs/notifiche-push.md](docs/notifiche-push.md).
  Il servizio riceve solo gli orari dei promemoria, mai importi o descrizioni. Nell'app Android (0.3.0) le stesse notifiche
  le programma l'app sul telefono, senza servizio di invio. I pulsanti di prova («Invia notifica di prova»,
  «Prova con Nummo chiusa») sono nascosti dal 21 novembre 2026; per il debugging si riattivano con `pushTests` in
  `src/features/notifications/NotificationsPage.tsx`.
- Senza notifiche di sistema (spente, browser che non le supporta, installazione senza servizio) non arriva alcun
  promemoria o riepilogo; la pagina Notifiche lo dice.

Preferenze e stato restano nel browser (`nummo.notifications.v1`, più lo stato per archivio
`nummo.notifications.v1.<local|UID>`; `nummo.push.v1` ricorda solo l'ultimo invio degli orari).

Ogni avviso ha il proprio interruttore, senza un interruttore generale; con le notifiche di sistema attive arriva sia ad
app aperta sia ad app chiusa.

- **Promemoria backup** (solo Standard; predefinito attivo, ogni settimana; anche ogni 14 giorni o ogni mese): arriva se
  è trascorso l'intervallo dall'ultimo backup **e** i dati sono cambiati da allora. Toccandolo si apre la pagina
  Notifiche con «Esporta backup» (esportazione JSON) e «Ricordamelo tra 3 giorni». Ogni download del backup completo,
  anche da Archiviazione e backup, conta come backup: il browser non dice se il file è stato davvero salvato e Nummo non
  lo chiede. In Avanzata non c'è: i dati sono in Firestore e il backup JSON resta una scelta manuale.
- **Riepilogo spese** (entrambe le modalità; predefinito attivo, ogni settimana): alla fine di ogni periodo (settimana
  lunedì–domenica, blocchi di 14 giorni, mese di calendario) una notifica apre la pagina Notifiche con totale, numero di spese, categoria principale e
  intervallo. Considera solo spese singole già effettuate: **abbonamenti e loro pagamenti esclusi**. Nessun avviso se
  nel periodo non ci sono spese; dopo una lunga assenza solo l'ultimo periodo concluso.

- **Orario delle notifiche** (Notifiche → «Orario delle notifiche»): Mattina (9:00, predefinito), Pranzo (13:00), Sera (19:00)
  o un'ora a scelta tra le 7 e le 22, sull'orologio del fuso orario del dispositivo o di uno scelto in Impostazioni (24 o 12 ore, sempre a scelta lì); vale per backup, riepilogo e rinnovi.
- **Rinnovi degli abbonamenti** (entrambe le modalità; predefinito attivo): una notifica all'orario scelto del giorno prima del
  rinnovo di un abbonamento attivo («Un abbonamento si rinnova il …»), che apre Uscite → Abbonamenti. Il servizio push
  riceve solo la data del rinnovo, mai nome o importo; ne tiene uno alla volta, il successivo viene programmato quando
  l'app invia di nuovo gli orari (a ogni apertura e modifica). Nessun avviso per rinnovi già troppo vicini.

Al primo avvio, quando si riattiva un avviso o si cambia la frequenza del riepilogo, si parte da quel momento: nessun
avviso immediato per il tempo già trascorso. Ogni avviso chiuso o rinviato non ricompare, neppure in altre schede.

Nota: in questa versione `build:cloud` richiede comunque le quattro variabili Firebase, quindi il sito pubblicato
offre entrambe le modalità; chi sceglie Standard non contatta mai Firebase.

## Il modello BYOF (modalità Avanzata)

Ogni installazione usa il **tuo** progetto Firebase (Authentication Google + Cloud Firestore)
e, se vuoi, il tuo Firebase Hosting. I dati restano nel tuo database; solo l'account Google
il cui UID è scritto in `config/owner` può leggerli e scriverli. Costi, quote, backup e
sicurezza del progetto sono una tua responsabilità (vedi [Sicurezza](#sicurezza-e-responsabilità)).
Due strade:

- **Collegare il tuo Firebase dall'app**, senza installare nulla: in Avanzata, «Usa il tuo progetto Firebase» (schermata di
  accesso) o «Collega il tuo Firebase» (schermata «Questo Nummo è privato») guidano i passaggi nella Console e chiedono il
  blocco `firebaseConfig`, salvato solo in quel browser (`nummo.firebaseConfig.v1`). Dopo il primo accesso, «Ultimo
  passaggio» mostra l'UID da scrivere in `config/owner`. Dettagli in [docs/firebase-personale.md](docs/firebase-personale.md).
- **Installare la tua copia**: le sezioni [Installazione](#installazione) e [Pubblicazione](#pubblicazione).

## Funzionalità

- **Scansione dello scontrino** in Nuova spesa, facoltativa e spenta di base: si attiva nella pagina **Lista scontrini** del menu account («Analisi scontrini con AI»; fino al 26 novembre 2026 nelle Impostazioni),
  dove si scelgono il servizio (Claude, OpenAI o Google Gemini), la chiave API personale e il modello; finché è spenta il pulsante
  «Scansiona scontrino» non compare. L'AI propone importo, data, descrizione, esercente e categoria da controllare prima di salvare.
  La chiave resta salvata solo in questo browser (una per servizio) e la foto viene inviata al servizio scelto solo dopo il consenso.
  Nessuna lettura sul dispositivo (OCR rimosso il 21 novembre 2026). Quando salvi la spesa, i dati letti (esercente, data, totale,
  prodotti e sconto, mai la foto) restano nella **Lista scontrini**, collegati alla spesa: si consultano lì, si eliminano da soli
  o insieme alla spesa, e fanno parte del backup JSON (versione 12).
- **Nuova spesa** con importo, data, descrizione, categoria ed **Esercente** facoltativo (suggerimenti dagli esercenti già usati, più frequenti e recenti per primi; «amazon» e «AMAZON» sono lo stesso esercente; pagina **Esercenti** dal menu account per rinominarli, unirli o eliminarli, togliendoli dalle spese); **Uscite**, con le viste **Spese** e **Abbonamenti**, ricerca, filtri, barra «< mese >» (Spese mostra il mese scelto), modifica ed eliminazione.
- **Link per compilare Nuova spesa** (vedi [sotto](#link-per-compilare-nuova-spesa)): un indirizzo come `…/#nuova?importo=12,50&descrizione=Bar`
  apre Nuova spesa con i campi già compilati, per un'automazione del telefono dopo un pagamento; si salva sempre e solo con «Salva».
- **Abbonamenti** settimanali, mensili e annuali, con prove gratuite, variazioni di prezzo, annullamento/riattivazione e cambi di frequenza futuri che conservano i pagamenti maturati.
- **Categorie** personalizzabili, con 39 icone selezionabili in tre stili, e **Analisi** con totali e grafici.
- **Fondi e budget** facoltativi: un fondo è un gruppo di spese (nome, colore, icona) con ricarica mensile e budget mensile facoltativi; la pagina Fondi mostra i budget del mese, «Aggiungi»/«Trasferisci» per i fondi con saldo e, aprendo un fondo, solo i totali del mese (aggiunte, trasferimenti, ricariche, speso). Nessuna cifra di saldo mostrata.
- **Templates** (facoltativi, dal menu account): spese già pronte (descrizione, importo, esercente facoltativo, categoria e fondo) da scegliere con il pulsante «Template» in cima a Nuova spesa (accanto a «Scansiona scontrino») per compilarla in un attimo. Spenti di base; si attivano nella pagina Templates. Inclusi nel backup JSON dalla versione 11.
- **Liste della spesa** con checklist, totale manuale e registrazione di una sola spesa per acquisto.
- **Archiviazione e backup**, dal menu account: dove sono i dati, protezione locale, cambio modalità; CSV per consultazione e importazione di spese singole (Excel/LibreOffice, con le colonne finali «Fondo» ed «Esercente») e backup JSON v12 (con i template e gli scontrini scansionati), unico formato di ripristino, con lettori delle versioni precedenti.
- Tema chiaro/scuro, colori personalizzabili e tre stili per le icone delle categorie (minimale, colorato o pixel art); layout per smartphone, tablet e desktop.
- Vibrazione breve, **solo nell'app Android** (dal 23 novembre; nel browser nessuna vibrazione), sempre della stessa intensità: al tocco della
  barra in basso, dei grafici di Analisi (blocchi, ciambella e righe della legenda), di «Salva» e «Crea» e al cambio tra Spese e Abbonamenti e
  della ricorrenza; accesa di base e disattivabile in **Impostazioni → Funzionalità → Vibrazione**. Segue il «Feedback tattile» di Android e
  funziona anche in silenzioso e in Non disturbare.
- Tasto **Indietro** di Android (e del browser): chiude il dialogo o il menu aperto, altrimenti torna alla pagina visitata prima, un passo
  alla volta; esce dall'app solo da Nuova spesa senza pagine precedenti né nulla aperto.
- **Impostazioni → Blocco dell'app**: Nummo chiede impronta, viso o il PIN del dispositivo all'apertura e quando ci torni dopo il tempo scelto
  (subito, 1, 5 o 15 minuti). Nasconde i dati sullo schermo, non li cifra. Se non riesci a sbloccare: in Avanzata esci e riaccedi con Google, in
  Standard lo disattivi con il **PIN di Nummo** (6 cifre) scelto quando lo accendi (con un blocco acceso prima, senza PIN, basta una conferma
  finché non imposti il PIN dalla stessa scheda). Il PIN è un deterrente come il blocco: resta solo nel browser come hash PBKDF2-SHA-256 con sale.
- Modalità Standard: **Impostazioni → Immagine del profilo** per il pulsante del menu, con uno dei cinque avatar proposti o una tua foto (resta solo
  sul dispositivo, non entra nel backup).
- Interfaccia in italiano e inglese: **Impostazioni → Lingua / Settings → Language**,
  dal menu account o dall'ingranaggio prima dell'accesso. Scelta immediata, salvata
  nel browser; italiano iniziale. Nomi e descrizioni dei dati esistenti restano invariati.
- **Notifiche** configurabili: promemoria per il backup JSON (Standard), riepilogo periodico delle spese e avviso il giorno prima del
  rinnovo di un abbonamento, solo come notifiche di sistema, anche ad app chiusa (Web Push, con servizio di invio da configurare;
  nell'app Android notifiche dell'app). Nessun avviso dentro l'app: dove le notifiche di sistema non sono disponibili, la pagina
  Notifiche lo dice.
- **Due modalità di archiviazione**: Standard (sul dispositivo, senza account, backup JSON manuale) e Avanzata (Firestore, con sincronizzazione dell'SDK). Solo web; vedi i [limiti](#installazione-come-pwa).

### Link per compilare Nuova spesa

Aggiungi all'indirizzo di Nummo `#nuova?` e i campi da compilare, separati da `&`:

| Parametro | Esempio | Note |
| --- | --- | --- |
| `importo` | `12,50`, `12.50`, `€ 1.234,56` | Simboli di valuta e spazi ignorati; separatore delle migliaia riconosciuto. |
| `descrizione` | `Bar` | Al massimo 100 caratteri, come nel campo. |
| `esercente` | `Bar Sport` | Al massimo 30 caratteri, come nel campo. |
| `data` | `2026-11-24`, `24/11/2026` | Vuota = oggi, come sempre. |
| `categoria` | `Alimentari` | Nome di una categoria esistente (maiuscole indifferenti); mai creata dal link. |
| `fondo` | `Casa`, `Nessuno` | Nome di un fondo attivo, oppure `Nessuno`. |

Esempio: `https://<il tuo sito>/#nuova?importo=4,20&descrizione=Colazione&esercente=Bar%20Sport&categoria=Alimentari`
(spazi e caratteri speciali codificati come in ogni indirizzo: `%20` o `+` per lo spazio).

- Il link **propone soltanto**: apre Nuova spesa, compila i campi indicati (sostituendo quello che contenevano, lasciando gli altri) e
  aspetta «Salva», con la validazione di sempre. Un valore che non si può usare (importo illeggibile, categoria o fondo che non esiste,
  parametro sconosciuto) viene lasciato fuori e un avviso lo dice.
- Funziona in entrambe le modalità; se serve prima l'accesso o lo sblocco, i campi si compilano subito dopo. L'indirizzo viene ripulito
  appena letto: ricaricare la pagina o tornare indietro non compila di nuovo. I valori restano nel dispositivo: nessun server li riceve.
- **iPhone (Comandi rapidi):** automazione personale «Transazione» (Wallet) → azione «Testo» con il link, inserendo come variabili
  l'importo e l'esercente della transazione → «Apri URL». **Android:** Tasker o MacroDroid, sulla notifica della banca, con un'azione
  «Apri URL» (o «Browse URL») sul link. Il link si apre nel browser, non nell'app Android di Nummo (che non riceve link esterni): in Standard i dati del browser e
  quelli dell'app sono archivi separati.

Stato: progetto personale con rilasci Hosting documentati in [HANDOFF.md](HANDOFF.md).
Le verifiche automatiche e in Chromium emulato sono distinte dai collaudi su dispositivi reali, ancora da completare.

## Requisiti

| Cosa | Dettaglio |
| --- | --- |
| Node.js | `^22.18`, `^24.3` o `^26` (meglio una LTS) e npm |
| Java | solo per gli emulatori locali (verificato con Java 21) |
| Account Google | solo per la modalità Avanzata (progetto Firebase e accesso) |
| Progetto Firebase | Authentication, Cloud Firestore e, per pubblicare, Hosting. Non servono Cloud Functions, service account né Blaze |

Hosting e Firestore hanno quote gratuite: controllale nella Console e nella
[documentazione dei limiti](https://firebase.google.com/docs/firestore/quotas), senza darle per illimitate.

## Installazione

Guida BYOF per la modalità Avanzata e per pubblicare il sito. Tutti i passaggi sono obbligatori, salvo dove indicato.

### 1. Prova locale senza Firebase (facoltativa)

```sh
git clone <URL-del-repository> nummo
cd nummo
npm ci
npm run emulators        # terminale 1: Auth e Firestore locali
npm run emulators:seed   # terminale 2, dopo l'avvio
npm run dev:demo              # demo con account simulati
```

La demo usa il progetto fittizio `demo-nummo` e ignora ogni configurazione reale. Nella schermata iniziale scegli
**Avanzata** per gli account simulati, oppure **Standard** per l'archivio sul dispositivo (non servono gli emulatori).

### 2. Crea il progetto Firebase

Nella [Console Firebase](https://console.firebase.google.com):

1. Crea un progetto e registra un'app **Web** (Impostazioni progetto → Le tue app).
2. **Authentication** → Metodo di accesso → abilita **Google**.
3. **Firestore Database** → crea il database `(default)`, edizione **Standard**, scegliendo la regione. Avvia in modalità **production**, non test.
4. Copia i quattro valori di `firebaseConfig`: `apiKey`, `authDomain`, `projectId`, `appId`. Sono pubblici, non segreti.

### 3. Configura le variabili

```sh
cp .env.example .env.local              # sviluppo (usato da npm run dev)
cp .env.example .env.production.local   # produzione (usato da build:cloud)
```

In entrambi compila le quattro variabili `EXPO_PUBLIC_FIREBASE_*`. Non aggiungere
`EXPO_PUBLIC_NUMMO_BACKEND` né variabili `*_EMULATOR`: l'ambiente lo scelgono i comandi npm,
e gli script si fermano se le trovano. I file `.env*` sono ignorati da Git.

### 4. Pubblica le regole Firestore

```sh
npx firebase login
npx firebase deploy --only firestore:rules --project ID_PROGETTO
```

`ID_PROGETTO` è il `projectId` del passaggio 2. Il repository non ha un progetto
predefinito: il flag `--project` è sempre richiesto.

### 5. Primo accesso e proprietario

1. Avvia l'app di produzione in locale: `npm run build:cloud && npm run preview:cloud`.
2. Accedi con Google. L'accesso riesce ma i dati risultano negati: è corretto, il proprietario non è ancora impostato.
3. Console → Authentication → Utenti: copia il tuo **UID** (non l'email).
4. Console → Firestore → crea la collezione `config`, documento `owner`, con un solo campo stringa `uid` uguale all'UID.
5. Ricarica l'app: ora puoi inserire una spesa. Verifica con un secondo account Google che l'accesso sia rifiutato.

Dettagli, motivazioni e sviluppo con Google reale: [docs/firebase-personale.md](docs/firebase-personale.md).

## Pubblicazione

Richiede Hosting attivo nel progetto (Console → Hosting → Inizia) e `npx firebase login`.

```sh
npm run deploy:hosting -- --dry-run            # build e controlli, mostra progetto e comando, non pubblica
npm run deploy:hosting -- --channel anteprima  # URL temporaneo (7 giorni), sito live invariato
npm run deploy:hosting                         # sito definitivo: https://ID_PROGETTO.web.app
```

Lo script legge il progetto da `EXPO_PUBLIC_FIREBASE_PROJECT_ID` (`.env.production.local` o shell),
ricostruisce con `build:cloud` e pubblica **solo Hosting**. Controlla sempre il progetto nel `--dry-run`.

**Domini per il login Google**: i domini `*.web.app` e `*.firebaseapp.com` del progetto sono autorizzati di
default. Aggiungi in Authentication → Impostazioni → Domini autorizzati gli URL dei canali di anteprima e
ogni dominio personalizzato.

**Accesso**: da desktop e smartphone basta aprire l'URL; in Standard si entra subito, in Avanzata accede l'account proprietario.

### Installazione come PWA

Esistono manifest e icone, quindi dal browser mobile (es. Chrome Android: ⋮ → «Installa app» o
«Aggiungi a schermata Home») si può aggiungere Nummo alla schermata Home. Limiti reali:

- Il service worker (`sw.js`) serve alle notifiche di sistema e, senza rete, mostra la pagina «Sei offline» di Nummo al posto di quella del browser;
  non mette in cache l'app né i dati: **non è garantita l'apertura a freddo senza rete**.
- In modalità Avanzata, con l'app aperta e senza rete, si possono inserire più spese di fila: restano sul dispositivo con l'etichetta
  «In attesa di invio» e partono al ritorno della connessione. Modifiche, eliminazioni, backup e importazioni richiedono la rete.
- L'installazione e il login da app installata non sono ancora stati provati su dispositivi reali (iOS compreso).

## Sviluppo e aggiornamenti

| Comando | Ambiente | Cosa fa |
| --- | --- | --- |
| `npm run dev:demo` | emulator | Tutto locale (`demo-nummo`), account simulati. Richiede `emulators` e `emulators:seed` |
| `npm run dev` | hybrid | Avvia o riusa Firestore locale, poi Expo; Google reale da `.env.local` |
| `npm run check:hybrid` | hybrid | Verifica l'endpoint locale prima di Expo; non avvia Firestore né controlla il proprietario |
| `npm run build:cloud` | cloud | Build di produzione in `dist/` con controlli bloccanti |
| `npm run preview:cloud` | cloud | Serve `dist/` in locale: usa il progetto reale |
| `npm run check` | – | Typecheck, test e build demo (`dist-demo/`, mai da pubblicare) |
| `npm run test:emulator` | emulator | Test di SDK e Security Rules su Auth/Firestore locali |
| `npm run test:hybrid` | emulator | Test isolati di avvio, riuso, arresto, persistenza e guasti del runner |

Con le quattro variabili Firebase in `.env.local`, basta un comando:

```sh
npm run dev
```

Il comando riusa Firestore solo se l'Emulator Hub lo identifica come appartenente al
progetto previsto; altrimenti lo avvia con i dati in `emulator-data/`. Ctrl+C attende
l'export e arresta solo i servizi avviati dal comando. Gli emulatori preesistenti
rimangono attivi. Il progetto locale deve avere `config/owner`: solo al primo uso,
da un secondo terminale, `npm run emulators:seed:owner -- ID_PROGETTO UID`.
Non viene copiato automaticamente dal cloud. Dettagli e recupero di export falliti
in [docs/firebase-personale.md](docs/firebase-personale.md).

Per aggiornare il tuo sito: scarica le modifiche (`git pull`, `npm ci`), esegui `npm run check`, poi `npm run deploy:hosting`.
Le **regole Firestore non vengono pubblicate da `deploy:hosting`**: dopo un aggiornamento che modifica `firestore.rules`
ripeti a mano `npx firebase deploy --only firestore:rules --project ID_PROGETTO`. Non usare `firebase deploy`
senza `--only`.

Architettura e convenzioni: [AGENTS.md](AGENTS.md) e [docs/architecture.md](docs/architecture.md).

## App Android

`android/` contiene un'app Android che apre il sito pubblicato in una WebView. Esiste per due cose che una pagina in Chrome non
può fare: la vibrazione come nelle app native, che funziona anche in silenzioso e in Non disturbare, e le barre di sistema del
colore dell'app. Dalla versione 0.2.0 offre anche l'**Avanzata**, con l'accesso Google del telefono, ma solo per il progetto Firebase
per cui è configurata (niente «Collega il tuo Firebase» nell'app). Dalla 0.3.0 ha anche le **notifiche**: le stesse della pagina
Notifiche, mostrate dall'app stessa all'orario scelto, anche ad app chiusa e senza il servizio di invio. I dati della Standard sono separati da
quelli di Chrome: per spostarli, esporta un backup dal browser e ripristinalo nell'app.

Serve l'SDK Android (`sdkmanager`: platform 36, build-tools) e un JDK 17 o più recente. In `android/local.properties`, personale e
ignorato da Git:

```properties
sdk.dir=/percorso/Android/Sdk
nummo.url=https://ID_PROGETTO.web.app/
# Avanzata: client web OAuth del progetto (client_type 3 di `firebase apps:sdkconfig ANDROID ID_APP`)
nummo.firebaseProject=ID_PROGETTO
nummo.googleClientId=…apps.googleusercontent.com
```

Per l'accesso Google registra nel progetto Firebase un'app Android con il pacchetto `app.nummo.android` e le impronte SHA-1 e
SHA-256 della tua chiave di firma (`firebase apps:create ANDROID`, poi `firebase apps:android:sha:create`).

Per la release serve una chiave di firma tua, anche questa ignorata da Git (`android/keystore.properties` con `storeFile`,
`storePassword`, `keyAlias`, `keyPassword`). **Conservane una copia:** senza la stessa chiave l'app non si aggiorna e va
disinstallata, perdendo i dati non salvati in un backup.

```bash
cd android
./gradlew assembleRelease   # app/build/outputs/apk/release/app-release.apk, da installare sul telefono
./gradlew assembleDebug     # prova sull'export locale: npm run build:demo, servire dist-demo su 127.0.0.1:8095, adb reverse tcp:8095 tcp:8095
```

L'app mostra sempre il sito pubblicato: le novità dell'interfaccia arrivano con `npm run deploy:hosting`, senza reinstallarla.

Gli APK firmati sono nelle **Releases** di GitHub (repository pubblico), una per versione dell'app, con tag `android-v<versione>`
sul commit da cui sono compilati. I rilasci del sito non hanno tag.

### Aggiornamenti dall'app (dalla 0.3.6)

L'app controlla le Releases a ogni apertura (API pubblica di GitHub, senza token né backend) e, se c'è una
versione più recente di quella installata, mostra «Aggiornamento disponibile» con le note della release come prima cosa sopra l'app: **non è obbligatorio**
(«Più tardi» o Indietro la chiudono) e ricompare a ogni apertura finché non aggiorni. Senza rete il controllo tace e l'app si usa normalmente. Da menu account → **Info** → «Aggiornamenti» si controlla subito («Controlla aggiornamenti») e si leggono le note delle
ultime versioni («Note di rilascio»). «Aggiorna» scarica l'APK dentro l'app con una barra di avanzamento, lo verifica (SHA-256 della
release, stesso pacchetto, versione più alta, **stessa chiave di firma**) e lo passa all'installatore di Android, che chiede sempre la
conferma; la prima volta Android chiede anche di consentire a Nummo di installare app («Consenti da questa fonte»). I dati restano:
un aggiornamento conserva l'archivio dell'app. L'app 0.3.5 (e precedenti) non sa scaricare da sola: il suo «Aggiorna» apre la
pagina della release su GitHub; dalla 0.3.4 in giù non conosce la propria versione e non propone nulla.

Perché una release sia vista dagli aggiornamenti, pubblicala così:

1. alza `versionCode` (sempre) e `versionName` in `android/app/build.gradle.kts`; la versione è solo numerica (per esempio `0.3.20`);
2. compila con la **stessa chiave** (`./gradlew assembleRelease`) e rinomina l'APK in `nummo-<versione>.apk`;
3. calcola l'impronta: `sha256sum nummo-<versione>.apk > nummo-<versione>.apk.sha256`;
4. crea la release, pubblicata (non bozza né pre-release) e marcata come «Latest», con tag `android-v<versione>` già inviato:
   `gh release create android-v<versione> nummo-<versione>.apk nummo-<versione>.apk.sha256 --verify-tag --title "Nummo Android <versione>" --notes-file note.md`.

Il corpo della release (Markdown: titoli `##`, elenchi, **grassetto**, `codice`) è il testo mostrato come «Novità». Una release con
un altro tag, senza `nummo-<versione>.apk` o con un nome di file diverso viene ignorata. GitHub fornisce da sé lo SHA-256 dell'APK
(`digest`); il file `.sha256` resta come riserva. Una release non può far installare un APK firmato con un'altra chiave, né una
versione precedente: Android e l'app la rifiutano.

## Sicurezza e responsabilità

- **Standard**: i dati non lasciano il dispositivo, salvo i file di backup che esporti tu. Chiunque usi quel browser li vede: non c'è accesso.
- **Avanzata**: l'accesso è riservato all'UID in `config/owner`, creato solo dalla Console: l'app non può nominare il proprietario, nemmeno per un progetto collegato dall'app.
- Le regole in `firestore.rules` sono la vera protezione dei dati (la `apiKey` è pubblica). Pubblicale prima dell'uso e non usare la modalità test.
- `.env.local`, `.env.production.local`, `.firebaserc` ed `emulator-data/` sono ignorati da Git: non versionarli e non pubblicarli. Non inserire chiavi di servizio nel frontend.
- **Backup**: da menu account → «Archiviazione e backup» scarichi il backup JSON (il CSV serve a consultare le spese e, importandolo, ad aggiungerne di nuove come spese singole; non ripristina il resto); fallo con regolarità e conservalo fuori dal sito. Firestore non è un backup.
- Cache su disco (`EXPO_PUBLIC_FIRESTORE_CACHE=persistent`): contiene dati personali finché resti connesso; «Esci» (in Archiviazione e backup) la cancella e ricarica la pagina sulla scelta della modalità (se un'altra scheda di Nummo è aperta la cancellazione non riesce e la cache resta fino a un'uscita successiva con una sola scheda). Su un dispositivo condiviso esci sempre.
- Costi, quote, fatturazione e conformità del progetto Firebase sono a tuo carico. Il software è fornito senza garanzie.

## Risoluzione dei problemi

| Sintomo | Causa e rimedio |
| --- | --- |
| `PERMISSION_DENIED` / accesso negato dopo il login | `config/owner` manca, o le regole non sono pubblicate nel progetto giusto. Controlla i passaggi 4 e 5 |
| Accesso negato con l'account giusto | L'`uid` in `config/owner` non coincide: va copiato da Authentication → Utenti (non email né ID Google) e il campo deve essere una stringa |
| `auth/unauthorized-domain` | Il dominio non è tra quelli autorizzati: Authentication → Impostazioni → Domini autorizzati |
| Popup di login bloccato | Consenti i popup per il sito e riprova dal tocco/clic |
| «Configurazione mancante» o `build:cloud` si ferma | Mancano le quattro `EXPO_PUBLIC_FIREBASE_*`, o hai valori in conflitto tra file e shell, o un file `.env*` contiene `EXPO_PUBLIC_NUMMO_BACKEND`/`*_EMULATOR` |
| Le modifiche a `.env.local` non hanno effetto | Riavvia Expo, se serve con `npx expo start --web --clear` (le variabili sono incorporate nel bundle); per la produzione ricostruisci |
| Porta degli emulatori occupata (9099, 8180, 4000) | Usa porte dedicate senza arrestare servizi preesistenti; vedi [Firebase personale](docs/firebase-personale.md#porte-occupate-nei-test) |
| `build:cloud`: «EXPO_PUBLIC_GOOGLE_CLIENT_ID non è ammessa» | Il backup su Google Drive è stato rimosso: togli la variabile da `.env.production.local` o dalla shell |
| «Dati non disponibili su questo dispositivo» | IndexedDB è bloccato (navigazione privata, dati dei siti disattivati): cambia impostazione o browser |
| La CLI Firebase non trova il progetto | Il repository non ha un progetto predefinito: aggiungi sempre `--project ID_PROGETTO` |

## Struttura del repository

| Percorso | Contenuto |
| --- | --- |
| `App.tsx`, `src/` | App web: `domain/` regole pure, `services/` archivi e integrazioni, `features/` pagine, `components/` e `theme/` controlli condivisi, `i18n/` testi inglesi |
| `tests/` | Test Node (`npm test`), emulatore (`tests/emulator/`) e runner hybrid |
| `firestore.rules`, `firebase.json`, `emulator-seed/` | Regole, Hosting ed emulatori (`public/firestore.rules` è la copia servita) |
| `android/` | App Android (WebView del sito pubblicato) |
| `push-service/` | Servizio facoltativo delle notifiche Web Push (Cloudflare Workers o Node locale) |
| `scripts/` | Build, controlli di ambiente, misure e generatori di dati di prova |
| `docs/` | Guide tematiche; `docs/testing/` backup di prova fittizi; `docs/design/` studi del logo |
| `AGENTS.md`, `CLAUDE.md`, `HANDOFF.md` | Istruzioni e stato operativo per gli assistenti di sviluppo |
| `recap.md`, `IMPLEMENTATION_PLAN.md`, `TODO.md`, `docs/handoff-archive.md`, `docs/progress.md` | Archivio storico: decisioni e prove delle fasi passate, non necessario per usare o modificare l'app |

## Licenza

Nummo è distribuito con la [GNU Affero General Public License v3.0](LICENSE) (`AGPL-3.0-only`). Chi pubblica una
versione modificata, anche solo come sito, deve offrire agli utenti il codice sorgente di quella versione (nell'app,
Info → «Codice sorgente» rimanda a questo repository). Il carattere Google Sans in `public/fonts/` è di Google e segue la
[SIL Open Font License 1.1](public/fonts/OFL.txt).

## Documentazione

Vedi l’[indice delle guide, delle istruzioni condivise e degli archivi](docs/README.md).
