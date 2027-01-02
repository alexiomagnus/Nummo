# Notifiche di sistema (Web Push)

Nummo usa solo notifiche di sistema. Il browser usa Web Push e richiede il permesso solo da un gesto: nella pagina Notifiche, in Impostazioni → Notifiche e tour o nella prima scheda del tour di benvenuto. I motivi per cui non si possono attivare sono in `pushMessage.ts`, comuni ai tre punti. L’interruttore delle Impostazioni spegne anche l’iscrizione del dispositivo. L’app Android pianifica notifiche locali con il ponte nativo. La sezione "Notifiche di sistema" compare solo se sono spente, bloccate, non disponibili o in errore. Per pubblicazione e prove correnti consultare [HANDOFF](../HANDOFF.md).

## Come funziona

```text
App (Standard o Avanzata)                Servizio push di Nummo               Servizio push del browser
 calcola QUANDO avvisare          ──►     conserva endpoint + orari     ──►    Google (Chrome/Edge/Android),
 (domain/pushSchedule.ts)                 invia all'orario un messaggio        Mozilla (Firefox), Apple (Safari/iOS)
 public/sw.js mostra la notifica  ◄──     cifrato senza dati di spesa   ◄──
```

- **Nessuna API del browser consegna in modo affidabile notifiche pianificate ad app chiusa senza un server**:
  Notification Triggers è stata abbandonata, Periodic Background Sync esiste solo in Chrome, solo per app installate,
  con frequenza decisa dal browser, e non esiste su iOS. Serve quindi un piccolo servizio di invio.
- **Il servizio non vede mai le spese.** È l'app, che i dati li ha, a calcolare gli orari con le stesse regole di
  `domain/notifications.ts` e a inviarli quando cambiano (al massimo un aggiornamento per pausa di 1,5 s, e almeno uno
  al giorno quando l'app viene aperta). Il servizio conserva solo: endpoint e chiavi della sottoscrizione, lingua
  (it/en), per ogni promemoria tipo, orario, intervallo di ripetizione (backup) e date del periodo (riepilogo), e l'ultima
  consegna per tipo. Nessun account, UID, indirizzo IP, importo, categoria o descrizione. Per i rinnovi degli abbonamenti
  solo la data del rinnovo (nessun nome). Per il budget solo il mese e il numero di fondi oltre il limite.
- **Un unico servizio per Standard e Avanzata**: non dipende da Firebase. In Standard non serve alcun account; in
  Avanzata non serve configurare nulla nel progetto Firebase personale.
- **Testi generici, mai inventati.** Il messaggio porta solo tipo e date; il testo lo scrive `public/sw.js`:
  - Riepilogo: "Riepilogo spese pronto — Il riepilogo dal 9 novembre al 15 novembre è pronto. Tocca per vederlo." Il riepilogo
    vero è calcolato **all'apertura**, sui dati attuali, abbonamenti compresi: totale, numero di spese, barra divisa per categoria con i
    colori di Analisi (fino a 5 voci, le minori in "Altre categorie") e "Vedi le spese", che apre le transazioni del periodo (2 gennaio 2027).
  - Backup (solo Standard): "I dati di Nummo sono cambiati dall'ultimo backup." È vero per costruzione:
    in Standard i dati cambiano solo con l'app aperta, e ogni cambio o backup scaricato ricalcola l'orario.
- **Regole mantenute**: riepilogo all’ora scelta del giorno dopo la fine del periodo di calendario
  (settimana lunedì–domenica, blocchi di 14 giorni dal 1° gennaio 2024, mese), solo se il periodo contiene già almeno
  una spesa o un pagamento di abbonamento (anche un rinnovo previsto entro la fine), mai per periodi conclusi prima dell'attivazione. Promemoria backup
  quando è passato l'intervallo dall'ultimo backup (o dall'attivazione) e i dati sono cambiati, ripetuto a
  ogni intervallo finché l'app non lo annulla; all'**orario scelto** dall'utente (7–22 sull’orologio del fuso configurato, predefinito 9:00; fuso e formato 24/12 ore in Impostazioni, orario in Notifiche. Il fuso automatico usa quello del dispositivo con ripiego Europe/Rome e le date civili dei periodi restano di Roma); un promemoria in ritardo aspetta la prossima occorrenza di quell'ora. "Ricordamelo tra 3 giorni" c'è sia sulla
  notifica (dove il sistema mostra le azioni: Chrome desktop/Android) sia nella pagina Notifiche. Lì il promemoria con le azioni è una riserva: compare solo se le notifiche di sistema non sono attive, se il servizio push non risponde o dopo il tocco sulla notifica del backup. Il backup conta al
  download del backup completo, senza conferma (dal 15 novembre).
  - Rinnovo (entrambe le modalità, dal 15 novembre): "Rinnovo in arrivo — Un abbonamento si rinnova il 18 novembre. Tocca per
    vedere i rinnovi." Il tocco apre Uscite → Abbonamenti. Orario: l'ora scelta del giorno prima del primo rinnovo di un abbonamento
    attivo (`renewalJob`, finestra di 45 giorni); un rinnovo il cui promemoria è già passato si salta. Il servizio tiene un solo
    promemoria `renewal` alla volta (chiave `renewal:AAAA-MM-GG`, mai consegnato due volte): il successivo viene programmato
    quando l'app invia di nuovo gli orari. Quando si aggiunge un tipo di promemoria, il Worker deve accettarlo prima del rilascio del client, perché una versione precedente può rifiutare l’intero elenco.
  - Budget (entrambe le modalità, dal 24 dicembre): "Budget superato — Hai superato il budget mensile di un fondo. Tocca per vedere i
    fondi." Il tocco apre Fondi. Vale per i fondi attivi e il mese in corso, oltre il limite e non al suo raggiungimento,
    contando spese e trasferimenti inviati (`budgetJob`). Se il budget è già superato parte subito, a qualsiasi ora. Se lo supererà un rinnovo previsto, arriva quel giorno
    all'ora scelta. La chiave `budget:AAAA-MM:N` contiene solo il mese e quanti fondi superano il budget. Nello stesso mese un nuovo avviso
    arriva solo se N aumenta. Gli APK fino alla 1.0.6 ignorano questo tipo.
- **Nessun duplicato**: un solo promemoria in attesa per tipo e sottoscrizione; un riepilogo già consegnato per quel
  periodo non viene rinviato; un backup già consegnato non viene anticipato da un nuovo invio degli orari; tag per tipo
  nel sistema (`nummo-backup`, `nummo-summary`, `nummo-renewal`, `nummo-budget`) e header `Topic` presso il servizio push. Non esistono avvisi in-app.
- **Errori**: endpoint scaduto (404/410) → sottoscrizione dimenticata; errore temporaneo → nuovo tentativo dopo 15 min,
  al massimo 5; dispositivi non più aperti da 120 giorni → dimenticati. `pushsubscriptionchange` → il service worker
  si reiscrive e sposta i promemoria (`/v1/renew`), inviando anche le chiavi della sottoscrizione precedente.
- **Prova di possesso**: conoscere l'endpoint non basta. Per modificare, provare, rinviare, spostare o cancellare un dispositivo già
  registrato il servizio confronta `auth`, il segreto casuale di 128 bit che il browser crea con la sottoscrizione. Se è diverso
  risponde 401 e l'app crea una nuova sottoscrizione, una volta sola. `/v1/renew` risponde 404 sia a un endpoint sconosciuto sia a
  un segreto errato: i promemoria tornano alla prossima apertura dell'app. Non servono migrazioni: `auth` era già conservato.
  Pubblicare prima il sito, poi il Worker: un `sw.js` precedente invia solo il vecchio endpoint.
- **Tocco**: apre Nummo sulla pagina Notifiche (con il riepilogo del periodo, o il promemoria backup con Esporta /
  Ricordamelo tra 3 giorni), riusando una finestra già aperta se c'è (prima quella in primo piano): le arriva un messaggio
  e cambia pagina da sola, senza ricaricare (bozze e stato restano); solo se il messaggio non si può consegnare la finestra
  va all'indirizzo `data.url` della notifica (`/?notifica=…&dal=…&al=…`, sempre dell'origine di Nummo), senza finestre
  se ne apre una nuova lì. Uguale su telefono e computer (24 novembre).
  Nell'app Android, se il sistema aveva chiuso Nummo in secondo piano, la pagina ripristinata non è ancora pronta al tocco:
  `MainActivity` conserva la destinazione e la riconsegna a caricamento finito (`sendOpenedNotification`).
- **Forma della notifica** (24 novembre, su richiesta): il titolo non ripete mai "Nummo", che il sistema mostra già
  nell'intestazione (il ripiego per un messaggio illeggibile è "Nuovo avviso"); `badge` = `/icons/badge-96.png`
  (silhouette bianca su trasparente, per la barra di stato di Android); `icon` resta di proposito un PNG trasparente
  (con l'icona dell'app Android la ripeterebbe a destra del testo, senza `icon` Chrome disegna un cerchio grigio con
  l'iniziale: scelta confermata il 24 novembre); `tag` per tipo, `renotify` solo per le prove (un promemoria
  aggiornato sostituisce il precedente in silenzio), `timestamp`, `data` = `{ kind, from, to, url }`. Un push che non è
  JSON si legge come testo: il nome di un tipo ("backup") vale quel tipo, il resto mostra il testo generico.
- **Suffisso del dominio**: Chrome e le WebAPK aggiungono "• dominio" all'intestazione delle notifiche Web Push, per
  sicurezza dell'origine; la pagina non può toglierlo. Lo toglierebbe solo la delega delle notifiche di una Trusted Web
  Activity (app Android TWA verificata con `/.well-known/assetlinks.json`). L'app di `android/` **non** è una TWA
  (WebView con notifiche locali proprie, già senza suffisso). Il modello con i segnaposto aggiunto il 24 novembre è stato
  tolto lo stesso giorno, su richiesta: per una TWA servirebbe il file vero (pacchetto e impronta SHA-256 del certificato
  di firma) in una cartella `public/.well-known/`, oggi assente: l'export di Expo la copierebbe e la CLI di Firebase la
  caricherebbe (`**/.*` esclude solo i nomi che iniziano col punto); esistendo in `dist/`, il rewrite della SPA non la
  intercetterebbe.

I pulsanti di prova restano nascosti dietro `pushTests` e servono al debug. Una notifica mostrata localmente verifica la resa. Per verificare la consegna ad app chiusa usare una prova push ritardata.

### File

| Percorso | Ruolo |
| --- | --- |
| `src/domain/pushSchedule.ts` | Orari di consegna (puro, testato in `tests/pushSchedule.test.ts`). |
| `src/services/pushNotifications.ts` | Supporto, service worker, permesso, sottoscrizione, invio orari, prove, apertura da notifica. |
| `src/features/notifications/usePushNotifications.ts` | Stato nella pagina e sincronizzazione degli orari. |
| `public/sw.js` | Notifiche (push, tocco, rinvio, rinnovo) e avvio senza rete (ultima versione dell'app, poi pagina offline; mai dati, vedi [Firebase personale](firebase-personale.md#offline-e-dispositivi)). |
| `push-service/` | Servizio di invio: `service.ts` (API e invio, SQL), `webPush.ts` (RFC 8291/8292 con WebCrypto), `worker.ts` (Cloudflare), `local.ts` (Node, prove), `keys.ts`. |

Nessuna dipendenza npm aggiunta: cifratura e firma usano WebCrypto; in locale l'archivio è `node:sqlite`.

## Costi e piattaforma consigliata

Consigliato **Cloudflare Workers + D1, piano gratuito**: nessuna carta di credito, cron ogni minuto incluso, limiti
(100 000 richieste/giorno, D1 5 milioni di letture e 100 000 scritture/giorno) molto oltre l'uso di un'app personale.
Il codice usa solo API web standard: può girare anche su un proprio server Node (`push-service/local.ts` come base)
o su Deno. Firebase Cloud Functions è stato scartato: richiede il piano Blaze con fatturazione, e legherebbe la
modalità Standard a Firebase.

**Abusi.** Il servizio non ha account (anche Standard registra i dispositivi) e l'indirizzo è nel bundle pubblico. Il
controllo dell'`Origin` ferma solo i browser: uno script può falsificarlo e consumare la quota gratuita. Per questo
`wrangler.toml.example` attiva il limite di Cloudflare (`[[ratelimits]]`, binding `RATE_LIMITER`): al massimo 20
scritture al minuto per indirizzo IP, poi risposta 429. La lettura del corpo si ferma oltre 8 KB. Il contatore resta in Cloudflare e non finisce in D1. Mantieni il blocco nel Worker pubblico. Il servizio locale non lo usa. Un tetto al numero di dispositivi è stato scartato: chi lo
riempie bloccherebbe le notifiche del proprietario fino alla pulizia dopo 120 giorni.

## Configurazione (manuale, richiede il tuo account)

Crea risorse cloud e va fatta da te. Il Worker `nummo-push` e il sito sono pubblicati: versione in uso in
[HANDOFF](../HANDOFF.md). I passaggi seguenti servono per una nuova installazione. Le tabelle D1 si creano da sole alla
prima richiesta.
`EXPO_PUBLIC_NUMMO_PUSH_KEY` è la chiave **pubblica** VAPID: il servizio non usa altre chiavi API.

1. Account Cloudflare gratuito; poi, dalla radice del repository:
   ```sh
   cd push-service
   cp wrangler.toml.example wrangler.toml          # ignorato da Git
   npx wrangler@4 login
   npx wrangler@4 d1 create nummo-push             # copia database_id in wrangler.toml
   node keys.ts                                    # solo in un terminale privato senza registrazione o log CI
   cd ..
   npx wrangler@4 secret put VAPID_PRIVATE_KEY --config push-service/wrangler.toml   # incolla la chiave privata
   ```
   **Sempre `--config push-service/wrangler.toml`** per `secret`, `deploy` e `d1 execute`: `npx` dentro il repository
   esegue wrangler dalla radice del pacchetto, dove non trova la configurazione e ne genera una automatica che pubblica
   `dist/` come Worker separato (successo il 14 novembre: Worker `nummo` creato per errore).
   In `wrangler.toml` imposta `VAPID_PUBLIC_KEY`, `VAPID_SUBJECT` (l'indirizzo del sito) e `ALLOWED_ORIGINS` (gli
   indirizzi esatti da cui apri Nummo, per esempio `https://PROGETTO.web.app,https://PROGETTO.firebaseapp.com`).
2. Prima di ogni pubblicazione verifica limite e cron dalla radice con Python 3.11 o successivo (sola libreria standard).
   Il controllo legge il file locale, senza interrogare Cloudflare. Verifica separatamente le origini e il database di destinazione.

   ```sh
   python3 scripts/check-push-config.py && npx wrangler@4 deploy --config push-service/wrangler.toml
   ```

   Annota l'indirizzo `https://nummo-push.<account>.workers.dev`. Le tabelle si creano da
   sole alla prima richiesta.
3. In `.env.production.local` aggiungi:
   ```sh
   EXPO_PUBLIC_NUMMO_PUSH_URL=https://nummo-push.<account>.workers.dev
   EXPO_PUBLIC_NUMMO_PUSH_KEY=<chiave pubblica VAPID>
   ```
   `build:cloud` le accetta solo insieme, in https e non locali; senza di esse la pagina dice "non configurate".
4. `npm run deploy:hosting` (con la tua autorizzazione) per pubblicare il sito con `sw.js`.

Le chiavi VAPID non vanno cambiate: con una chiave nuova ogni dispositivo deve riattivare le notifiche (l'app lo fa
da sola alla riattivazione, sostituendo la vecchia sottoscrizione).

## Prova sul tuo dispositivo

- **Pulsanti nascosti dal 21 novembre 2026:** per mostrarli di nuovo durante il debugging impostare `pushTests = true` in
  `src/features/notifications/NotificationsPage.tsx` (hook, API `/v1/test` e testi invariati).
- **Aspetto**: Notifiche → "Invia notifica di prova". È una vera notifica di sistema, mostrata dal service worker,
  ma **non passa dal servizio push**: prova solo permesso e aspetto.
- **Consegna ad app chiusa**: "Prova con Nummo chiusa", poi chiudi Nummo (su telefono anche dall'elenco delle app
  recenti). Entro circa un minuto arriva "Notifica push di prova — Arrivata dal servizio di notifiche". Solo questa
  prova certifica la ricezione ad app chiusa sul dispositivo.
- Sul computer, in locale: `node push-service/local.ts` (chiavi in `push-service/.local/`, ignorate), poi una build
  con `EXPO_PUBLIC_NUMMO_PUSH_URL=http://127.0.0.1:8790` e la chiave stampata, servita su `http://localhost:8091`
  (origine ammessa con `PUSH_ALLOWED_ORIGINS`).

## Compatibilità

| Piattaforma | Stato |
| --- | --- |
| Chrome/Edge desktop (Windows, Linux, macOS) | Supportato; ad app chiusa serve il browser in esecuzione (anche in background). |
| Brave (desktop) | Supportato dopo aver attivato "Use Google services for push messaging" in `brave://settings/privacy` e riavviato il browser; altrimenti l'iscrizione fallisce ("Il browser non è riuscito a iscriversi…"). Verificato dall'utente il 14 novembre 2026. |
| Chrome Android | Supportato, anche senza installazione; azione "Ricordamelo tra 3 giorni" sulla notifica. |
| Firefox desktop/Android | Supportato (servizio Mozilla); il permesso va chiesto da un gesto, come fa la pagina. |
| Safari macOS 16+ | Supportato (servizio Apple); azioni sulla notifica non mostrate. |
| iPhone/iPad (iOS/iPadOS 16.4+) | **Solo con Nummo aggiunta alla schermata Home** e aperta da lì; la pagina lo spiega. Azioni non mostrate. |
| Browser senza Push API, finestre private di alcuni browser | La pagina dice "non supporta"; nessun avviso (nessun ripiego in-app dalla fase 2). |

## Verifiche eseguite (14 novembre 2026)

- Test automatici: vettore ufficiale RFC 8291 (cifratura identica byte per byte), firma VAPID verificata, decifratura
  lato dispositivo simulato; API del servizio (origini, endpoint ammessi, dedup, ripetizioni, 410, tentativi, prove,
  rinvio, rinnovo, pulizia, campi conservati); orari (ora legale, fascia 9–21, periodi, spese assenti); service worker in
  sandbox (testi it/en, icone, tag, tocco con e senza finestra aperta, rinvio).
- **Consegna reale, solo desktop Linux**: Chromium 156 headless, profilo temporaneo, servizio `local.ts` sul computer,
  build demo in Standard. Sottoscrizione presso Google (`jmt17.google.com`), orari registrati (backup e, dopo una spesa,
  riepilogo alle 9 del 16 novembre), notifica locale, **push di prova ricevuta e mostrata dal service worker con nessuna
  pagina di Nummo aperta** (circa 30 s), apertura da URL di notifica e messaggio a finestra già aperta, disattivazione:
  23/23. La registrazione di Chromium presso Google è risultata a volte lenta o fallita (`PHONE_REGISTRATION_ERROR`):
  problema del browser, che la pagina ora distingue da un errore del servizio Nummo.
- **Non verificato**: il clic reale sulla notifica del sistema operativo (il browser consente `openWindow` solo a un clic
  vero; coperto dal test in sandbox), Firefox, Safari, Android, iOS, app installata, Windows/macOS, modalità Avanzata nel
  browser (stessa logica, senza promemoria backup), Cloudflare Workers/D1 reali (il Worker è stato
  pubblicato dopo queste prove).

## Fase 2: rimozione degli avvisi in-app — eseguita il 15 novembre 2026

Eseguita su richiesta dell'utente ("voglio solo le notifiche del sistema operativo"), con queste scelte:
"Hai salvato il backup?" è stato **eliminato** (non spostato): il download del backup completo conta come backup; gli
ascoltatori `focus`/`visibilitychange` restano per aggiornare lo stato della pagina Notifiche.
