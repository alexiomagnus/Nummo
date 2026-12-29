# Avvio dell'app: diagnosi, misure e procedura

Diagnosi dell'8 novembre 2026, con aggiornamenti datati nelle sezioni. Le misure di avvio sono **emulate** (Chromium headless con profilo Pixel, CPU e rete rallentate,
Auth e Firestore degli emulatori): **non** sono state eseguite su un Pixel 8 reale.
Sul telefono sono stati misurati il [cambio pagina](#cambio-pagina) e la [tastiera](android-tastiera.md#misure-su-pixel-8). Decisioni di architettura: `architecture.md`.

## Sequenza osservata (prima delle correzioni)

Riprodotta in emulazione, identica alla segnalazione dal Pixel 8:

1. splash Android (sfondo `background_color` `#0F1511` dal manifest, icona del manifest);
2. pagina vuota con lo sfondo statico dell'HTML (schema Menta, **diverso** da quello scelto dall'utente);
3. intestazione con indicatore "Caricamento della sessione" (guscio della schermata di accesso, senza navigazione);
4. cambio di guscio: titolo, barra di navigazione e indicatore "Caricamento dei dati", modulo invisibile;
5. modulo completo.

## Cause

| Causa | Stato | Controllabile dall'app |
| --- | --- | --- |
| Sfondo dell'HTML fisso (Menta) ≠ tema/accento scelti: due cambi di colore prima del contenuto | **Confermata** (3 fotogrammi, `bgColours` 2) | Sì |
| Il primo render mostrava solo guscio + spinner; il modulo arrivava dopo sessione e dati (≈ 1 s di schermate "vuote" in emulazione) | **Confermata** | Sì |
| `SafeAreaProvider` non rende i figli finché un effetto non ha misurato i margini (un commit in più) | **Confermata** nel sorgente e nei tempi | Sì |
| Il ripristino della sessione salvata attende una richiesta di rete (`reloadAndSetCurrentUserOrClear`; due se il token è scaduto) | **Confermata** nel codice dell'SDK; il costo reale dipende dalla rete | Solo mascherabile (segnaposto) |
| Su browser mobili l'SDK Auth inizializza subito il resolver del popup (script gapi + iframe) e **solo dopo** ripristina la sessione | **Confermata** nel codice (`_shouldInitProactively`) e nelle richieste di rete emulate; il ritardo su rete reale non è misurato | Sì, con cautela (vedi sotto) |
| Font richiesto solo dopo il mount di React (`@font-face` iniettato da un effetto): prima il testo usa il font di ripiego | **Confermata** (richiesta a 421 ms prima, a ≈ 10 ms ora) | Sì |
| Attesa dei primi snapshot Firestore (connessione + token) | Confermata, inevitabile | No, solo mascherabile |
| Bundle unico da 2,2 MB (437 KB con Brotli) | Pesava solo all'avvio a freddo dopo un deploy; da riapertura la cache HTTP lo serviva in ≈ 10 ms | Corretto in seguito: [Avanzata in un file separato](#caricamento-separato-di-avanzata) |
| Splash Android: colore e icona statici del manifest | Confermata | No: il manifest non segue tema/accento; dal 26 novembre 2026 sfondo `#0F1115` (prima `#0F1511`); la barra di navigazione dell’app installata usa invece `theme_color` `#121212` |
| Ripresa dell'app già in memoria da "Recenti" | Gestita da Android/Chrome | No: nessun avvio da rifare |

## Correzioni

- **Sfondo coerente dal primo fotogramma:** `GlobalStyle` salva in `nummo.boot-theme.v1` lo sfondo di entrambi gli schemi
  (chiaro/scuro) della tinta scelta; lo script inline `nummo-boot` di `public/index.html` lo applica prima del bundle
  (con tema "sistema" sceglie in base al dispositivo) e aggiorna `theme-color`. Valori non validi o storage negato: restano i colori statici.
- **Segnaposto `StartupWorkspace`:** se l'ultima visita era una sessione, mentre Auth ripristina l'utente e finché
  `DataWorkspace` non è pronto (dati pronti, errore o 4 s) vengono mostrati lo stesso guscio, il titolo della pagina iniziale e
  l'indicatore di caricamento, in un contenitore `inert`. Non legge né scrive nulla. Fino al 9 novembre conteneva anche il modulo
  a campi disabilitati, a cui si riferiscono le misure sotto.
- **Indizio di sessione** (`nummo.session.hint.v1` = `cloud|local`, scritto a login, cancellato a logout/sessione assente):
  decide il segnaposto e le connessioni anticipate. **Non concede accesso e non contiene identità**: la schermata reale
  richiede sempre Firebase Auth.
- **Connessioni anticipate:** con indizio `cloud`, `preconnect` verso `identitytoolkit`, `securetoken` e `firestore.googleapis.com`.
  Solo dopo una sessione cloud, così la guida pubblica e gli utenti non connessi non contattano Google. **Effetto non misurabile
  in emulazione.**
- **Auth senza resolver all'avvio quando c'è l'indizio:** `firebase.ts` non passa `popupRedirectResolver` a `initializeAuth` e lo
  passa a `signInWithPopup`. Il ripristino della sessione non aspetta più gapi/iframe (richieste sparite nel log). Senza indizio
  (primo accesso, sessione assente) il comportamento è quello precedente. Compromesso: dopo un logout o con sessione scaduta il
  primo accesso inizializza il resolver al clic; su Chrome Android il popup è consentito (attivazione utente ≈ 5 s) e, se il browser
  lo bloccasse, compare il messaggio `auth/popup-blocked` e il secondo tentativo trova il resolver già pronto.
- **Avvio dei servizi all'import** (`warmUpServices` in `AdvancedRoot.tsx`): il ripristino della sessione parte durante il primo render
  invece che dopo.
- **Margini di sicurezza iniziali** (`initialSafeAreaMetrics`): i figli di `SafeAreaProvider` si renderizzano nel primo commit.
- **Font:** `@font-face` nell'HTML e `preload` del sottoinsieme latino (stesso file, nessun dato in più per chi usa il font di sistema
  salvo ≈ 36 KB scaricati).

Nessun ritardo artificiale, animazione aggiunta o cache applicativa. Rules, schema, dipendenze e Material 3 invariati.

## Misure (emulazione)

Mediana di 9 esecuzioni, Chromium 412×915 (DPR 2,625, UA Android), tema scuro/ambra, utente salvato, build di produzione
`emulator` servita con Brotli e cache come Hosting. "A freddo" = cache HTTP vuota; "a caldo" = bundle in cache.
Reti: `4g` = 40 ms RTT, 8 Mbit/s; `slow4g` = 150 ms, 1,6 Mbit/s. Valori in ms dall'inizio della navigazione.

| Condizione | Fase | Prima | Dopo |
| --- | --- | --- | --- |
| CPU ×2, rete veloce | a caldo: modulo visibile / pronto | 747 / 747 | **248** / **632** |
| | a freddo: modulo visibile / pronto | 1094 / 1094 | **539** / **924** |
| | schermate senza modulo (solo spinner) | 537 | **0** |
| CPU ×4, 4g | a caldo: modulo visibile / pronto | 1424 / 1424 | **593** / 1491 |
| | a freddo: modulo visibile / pronto | 2883 / 2883 | **1731** / **2648** |
| | schermate senza modulo | 1020 (caldo), 1409 (freddo) | **0** |
| CPU ×4, slow4g | a caldo: modulo visibile / pronto | 1807 / 1807 | **668** / 1845 |
| | a freddo: modulo visibile / pronto | 5562 / 5562 | **4270** / **5408** |
| Tutte | colori di sfondo distinti prima del contenuto | 2 | **1** |

"Modulo visibile" = primo fotogramma con il modulo (prima: reale, dopo: segnaposto); "pronto" = modulo reale, dati caricati, segnaposto rimosso.

Letture oneste dei numeri:

- Il primo contenuto utile arriva **500–1300 ms prima**; le schermate intermedie senza modulo scompaiono.
- Il tempo "pronto" migliora con CPU ×2 (−115/−170 ms), è **alla pari** con CPU ×4 a caldo e migliora di 140–235 ms a freddo.
- Il primo commit è più pesante (renderizza il modulo): `reactMounted` e il primo paint di testo arrivano **più tardi** di 100–300 ms
  in emulazione (a caldo CPU ×4: 289 → 593 ms), ma con contenuto completo al posto di un guscio vuoto.
- La rimozione dell'attesa di gapi non compare in questa tabella con rete veloce; è visibile nelle richieste (nessuna `api.js`/iframe
  prima del ripristino) e dovrebbe pesare di più su rete mobile reale. **Non misurato su rete reale.**
- Varianza elevata tra esecuzioni sullo stesso computer (decine di ms, alcuni outlier da 5–11 s esclusi dalla mediana): differenze
  inferiori a ≈ 100 ms non vanno interpretate.

## Procedura riproducibile (emulazione)

1. Config temporanea nella radice con porte alternative (Auth 19099, Firestore 19280, hub 19440, logging 19450, websocket 19151,
   UI disattivata), copiando `firebase.json`; `npx firebase emulators:start --only auth,firestore --project demo-nummo --config FILE
   --import emulator-seed`; `FIRESTORE_PORT=19280 node scripts/seed-demo.ts`.
2. Build di produzione fuori da `dist-demo/`:
   `EXPO_NO_DOTENV=1 EXPO_PUBLIC_NUMMO_BACKEND=emulator EXPO_PUBLIC_AUTH_EMULATOR=127.0.0.1:19099 EXPO_PUBLIC_FIRESTORE_EMULATOR=127.0.0.1:19280 npx expo export --platform web --output-dir /tmp/nummo-perf`.
3. `node scripts/measure-startup.mjs --dist /tmp/nummo-perf --cpu 4 --net 4g --runs 9` (opzioni: `--theme`, `--vp`, `--session out`,
   `--hint none|cloud|local`, `--snap DIR` per i fotogrammi a ogni cambio di stato). Serve Chromium (`chromium`) e nessuna dipendenza.
   Per un confronto, costruire e misurare anche la versione precedente (`git stash` o un worktree) con gli stessi parametri.
4. Arrestare gli emulatori (Ctrl+C) e rimuovere la config temporanea. Non usare 8180/9099 se l'utente ha `npm run dev` attivo.

## Procedura sul Pixel 8

L'[audit Android del 24 dicembre 2026](../reports/qa/audit-android-2026-12-24.md#prestazioni) ha misurato l'APK di debug 1.0.15 in Standard, con la build demo servita dal
computer: avvio a freddo dell'activity 755 ms (mediana di 5) e modulo pronto in 1.230–1.286 ms con 7.515 spese. Restano da misurare la PWA,
Avanzata e la rete mobile, con la procedura seguente.

Build `cloud` pubblicata solo con autorizzazione (`deploy:hosting -- --channel anteprima` per non toccare il sito live).

1. Installare la PWA dall'anteprima, accedere una volta e chiudere l'app dai Recenti.
2. Collegare il telefono (debug USB), aprire `chrome://inspect/#devices` sul computer, ispezionare la PWA e registrare in **Performance**
   (con "Screenshots") l'apertura dalla Home: avvio a freddo (app chiusa), riapertura dopo > 1 h (token scaduto), con rete 4G e Wi-Fi.
3. Confrontare: colore dello sfondo all'uscita della splash, presenza di schermate senza modulo, tempo fino al modulo con campi,
   tempo fino ad "Sincronizzato", richieste di rete prima del primo `accounts:lookup` (non devono comparire `api.js` né iframe).
4. Provare il login dopo "Esci" e con sessione scaduta: il popup Google deve aprirsi al primo tocco; annotare un eventuale
   `auth/popup-blocked`.
5. Registrare il video dello schermo come nella segnalazione originale e confrontarlo con quello precedente.

Per la WebView, usare anche l'APK di debug sullo stesso telefono e una build demo su loopback via `adb reverse tcp:8095 tcp:8095`. Importare la fixture sintetica prima delle misure. Dopo aver aperto l'app online, togliere l'accesso al server, arrestare l'app e riaprirla. Verificare che l'app si apra con l'archivio, ridare accesso al server e controllare che riaprendola arrivi la versione corrente. Premere Home e riaprire per verificare la conservazione della pagina. In Info provare la finestra di aggiornamento con una risposta di prova, senza installare un APK da quella risposta. In Uscite registrare l'apertura e lo scorrimento con 1.400 spese del mese, annotando WebView, refresh del display e rete.

Nel Pixel 8 virtuale con Android 15 e SwiftShader, il rientro dopo Home ha conservato la pagina. La WebView ha mostrato l'avviso con una release sintetica. La prova dell'arresto senza server precede l'avvio offline (`0c9c5a4`): si apriva la pagina offline. Ora si apre l'ultima versione completa conservata ([Offline e dispositivi](firebase-personale.md#offline-e-dispositivi)). Un'apertura di Uscite ha richiesto circa 1,0 s fino alle prime righe, con 940 nodi DOM. Lo scorrimento programmato ha mostrato pause nell'emulatore. Per stimare fluidità, RAM e batteria serve il telefono fisico.

## Limiti rimasti

- Nessuna misura dell'avvio su rete mobile reale, della PWA o di Avanzata su telefono; effetto di `preconnect` e della rimozione di gapi non quantificato.
- Splash Android: sfondo `#0F1115` (prima `#0F1511`) e icona statici (WebAPK aggiornato dal manifest solo periodicamente o dopo reinstallazione).
  Con tema chiaro la transizione splash scura → pagina chiara resta visibile.
- Indizio presente ma sessione scaduta o revocata: il segnaposto compare e poi lascia il posto alla schermata di accesso (verificato
  in emulazione, 1 cambio di schermata). Primo accesso o logout: nessun segnaposto.
- FCP e primo paint di testo più tardi di 100–300 ms (emulazione) per il primo commit più pesante.
- Il segnaposto non contiene più un secondo modulo (dal 9 novembre: guscio, titolo e indicatore di caricamento).
- Avanzata e SDK Firebase stanno in un [file separato](#caricamento-separato-di-avanzata). Ulteriori divisioni solo se un test reale mostrerà l'avvio a freddo come problema.

## Issue #4 e #5 — verifica del 10 novembre 2026 (emulazione)

**Causa trovata e corretta (#5, lato app).** Misura con fotogrammi a ogni cambio di stato (`measure-startup.mjs --snap`, CPU ×4,
4g, tema chiaro, 412×915): nel segnaposto `StartupWorkspace` il titolo "Nuova spesa" e l'indicatore comparivano **a metà
schermo**, perché su smartphone `AppShell` centra verticalmente le pagine corte di Nuova spesa e il segnaposto non aveva l'area
del modulo che nella pagina reale occupa l'altezza. All'arrivo dei dati il titolo saltava di ≈ 350 px verso l'alto: uno
sfarfallio visibile proprio nel momento descritto dalla segnalazione ("interfaccia caricata, poi di nuovo un cambio"). Ora il
segnaposto ha la stessa struttura della pagina reale (area che cresce, indicatore sovrapposto in alto): titolo e indicatore restano
fermi dal segnaposto al modulo. Sequenza misurata dopo la correzione: sfondo del tema (≈ 110 ms) → guscio con titolo in alto e
indicatore (≈ 620 ms) → stessa pagina con intestazione completa (≈ 1040 ms) → modulo (≈ 1380 ms); un solo colore di sfondo,
nessun ricaricamento, nessun logo centrale disegnato dalla pagina. Emulazione, non Pixel 8.

**Cosa resta di piattaforma (non correggibile dalla pagina).**
- La splash con il logo è di Android/Chrome (manifest: `background_color` `#0F1115` + icona). Su Android 12+ può comparire prima la
  splash di sistema (icona del launcher) e poi quella della WebAPK; Chrome la dissolve sopra la pagina già dipinta: è il "logo
  sovrapposto". Con tema chiaro il passaggio splash scura → pagina chiara resta visibile.
- App Android (APK, Android 12+): splash propria con il logo che si disegna in 900 ms (700 fino alla 1.0.13, `splash_logo_animated.xml`), sfondo bianco e
  "n" nera col tema chiaro, `#0F1115` e "n" chiara col tema scuro. La pagina comunica "Tema" con `setThemeMode` del ponte e Kotlin
  lo salva con `UiModeManager.setApplicationNightMode`, perché la splash compare prima del codice dell'app. Vale dall'avvio
  successivo; con "Sistema" segue Android. `uiMode` in `configChanges` evita che il cambio di tema ricrei l'activity e ricarichi
  la pagina. Se la pagina è pronta prima, `finishSplash` attende la fine del disegno, poi dissolve in 180 ms anche `iconView`, che non segue
  l'opacità della splash. Su Android 11 cambia solo lo sfondo, secondo il tema di sistema. Gli APK fino alla 1.0.0 ignorano il metodo.
- #4: la barra di navigazione dell'app installata usa solo il `theme_color` del manifest salvato nella WebAPK (`#121212`, scuro in
  entrambi i temi). Un tema chiaro con barra chiara **non è ottenibile** dalla pagina; nessun workaround
  introdotto. Il criterio "tema chiaro: sfondo chiaro" della issue va dichiarato non realizzabile.

**Prove necessarie sul Pixel 8 (prima della chiusura, con autorizzazione al deploy).**
1. Pubblicare il sito (o un canale di anteprima) con questa correzione; su `chrome://webapks` controllare data di aggiornamento e
   `Theme color` = `#121212` della WebAPK installata; se è ancora `#F5FBF5`/`#0F1511`, reinstallare l'app.
2. #4: aprire Nuova spesa con tema chiaro e scuro; fotografare la barra gestuale: atteso scuro in entrambi con indicatore leggibile,
   nessuna fascia bianca; nessuna regressione della pillola di navigazione.
3. #5: registrare lo schermo a 60 fps per tre aperture: a freddo (app chiusa dai Recenti), dopo > 1 h, e riapertura dai Recenti.
   In parallelo `adb logcat | grep -iE "splash|webapk"` e debug remoto (`chrome://inspect`): in console
   `performance.getEntriesByType('navigation').length` deve essere 1 e `performance.getEntriesByType('navigation')[0].type`
   `navigate` (un `reload` indicherebbe un ricaricamento). Annotare versione di Android, Chrome e del launcher.
4. Classificare il video: due splash consecutive prima della pagina = splash di sistema + WebAPK (piattaforma); titolo che salta =
   regressione di questa correzione; pagina visibile e poi di nuovo splash completa con nuova navigazione = da analizzare (non
   riprodotto in emulazione).

## Tastiera e ridisegni dello sfondo

Per verificare le azioni dei moduli eseguire `node scripts/check-keyboard.mjs dist-demo --field dialog --steps 12 --cycles 2` dopo la build demo. Lo script controlla la visibilità del campo attivo, la permanenza delle azioni durante il ridimensionamento e la possibilità di raggiungerle scorrendo. Usare `--field fund` per Nuovo fondo e `--field low --switch` per Nuova spesa. Le opzioni `--lang en`, `--webview`, `--ios` e `--hardware` provano l’inglese, il ponte Android simulato, il visual viewport di Safari simulato e il ridimensionamento desktop con tastiera fisica simulata. Il collaudo Chromium in IT/EN copre layout da 320 a 1280 px. Per le transizioni dell’APK 1.0.0 eseguire `node scripts/check-ime-transitions.mjs dist-demo`, che confronta ponte vecchio e nuovo con il ponte simulato. Su APK verificare autofocus, passaggio numerico/testuale e chiusura con Indietro usando la tastiera reale.

Nel checkout della 0.3.23 gli schermi compatti seguono il viewport via CSS. Il canvas conserva le posizioni durante il resize e rinvia il ridimensionamento del bitmap a viewport stabile. La shell sospende il proprio canvas dietro schermi opachi senza posizioni intermedie, dopo l'ingresso. I canvas si fermano a pagina nascosta e durante il cambio tema. Il cursore degli interruttori si muove via CSS, con percorso per movimento ridotto.

Dati dal registro del 28 novembre 2026. In Chromium a 390×844 sono stati provati Importo, Nuova lista e Uscite → Modifica spesa → Categoria. In Modifica spesa con tastiera simulata in sei passi la radice ha seguito il viewport e i campi sono rimasti in vista. Rilevati sei task da 51–54 ms.

Per l'audit dello sfondo in modalità Standard, Chromium headless a 390×844 con CPU 4×, tre prove prima e tre dopo. Con Nuova lista aperta i ridisegni in un secondo sono passati da 104–116 su due canvas a 61 su uno, il p95 degli intervalli tra callback da 33,3–33,4 a 16,7–16,8 ms. La mediana di `TaskDuration` CDP in tre finestre da due secondi è scesa da 1.990 a 1.506 ms. Heap JS dopo GC circa 10,6 MiB. L'avvio fino al modulo è variato da 2,5–4,3 s a 2,5–4,0 s, con ampia sovrapposizione. Sono riusciti `npm run check` e `assembleDebug` offline.

Nel confronto per Android 0.3.24, Pixel 8 virtuale con Android 15 e Gboard, la WebView di riferimento ha mantenuto lo stesso canvas. La sua altezza CSS è passata da 915 a 623 e 578 px durante il cambio di tastiera, con riallocazione del bitmap da 1830 a 1246 e 1156 px. La barra ha cambiato opacità e `display` a scatti. Con la correzione, durante due cicli nello stesso viewport, il canvas è rimasto a 915 px CSS e 1830 px bitmap, con ridisegni progressivi. La barra ha mantenuto posizione, larghezza e nodo DOM. Con tre pulsanti e viewport 366×732, lo sfondo Anelli è rimasto a 732 px CSS. Per i contratti della barra vedere [Interfaccia](interfaccia.md#overlay-indietro-e-tastiera).

Nel confronto fra bundle sulla WebView di debug di Android emulato, alla comparsa della tastiera l’azione di Nuova lista si spostava di 24 px CSS mentre il viewport era ancora a 914 px. In uscita la copia restava a 578 px con il viewport già a 805 px e la pillola tornava visibile appena il campo perdeva il focus. Con la correzione la copia segue il viewport, le azioni prendono il margine di sistema residuo e la pillola torna in base allo spostamento ancora misurato. Con viewport simulato di 320 px, il bordo inferiore dell’azione passa da 396 a 296 px. Queste misure descrivono geometria e ordine degli eventi. L’AVD ha mostrato ritardi di rendering e resta da verificare il ritmo dei frame su telefono.

Le registrazioni e i contatori dei frame di questa sezione provengono da un emulatore con rendering software. Le misure a 120 Hz sul telefono sono in [App Android e tastiera](android-tastiera.md#misure-su-pixel-8).

## Cambio pagina

Misure del 20 dicembre 2026 su Pixel 8 (Android 17, 120 Hz, WebView 159). APK di debug 1.0.0 con la build demo su `adb reverse tcp:8095`, modalità Standard con un archivio sintetico di 879 spese (265 nel mese corrente) ricavato dalla fixture volume v12. Ciclo Analisi → Fondi → Liste → Uscite, un tocco ogni 1,2 s via `adb shell input tap`. Frame dell'app con `dumpsys gfxinfo` (la composizione della WebView, `DrawFn_DrawVk`, gira sul RenderThread dell'app). Ritardo tocco → animazione d'ingresso e frame lunghi misurati nella pagina (`long-animation-frame`, rAF) via CDP, senza tracing né profiler: entrambi gonfiano i tempi di 2–4 volte.

| | Frame oltre 8,3 ms (gfxinfo legacy) | p50 / p90 | Tocco → ingresso (mediana, max) | Frame lungo su Uscite |
| --- | --- | --- | --- | --- |
| Prima (barre sfocate, sfondo sempre animato) | 28–33 % | 9–10 / 13–17 ms | 74, 111 ms | 98–103 ms |
| Barre opache e sfondo in pausa all'ingresso | 13 % | 7 / 11 ms | 60–69, 85 ms | 0–64 ms |

Release 1.0.0 sull'archivio Avanzata del proprietario, 20 cambi per prova con `gfxinfo`: 34 %, p50/p90/p99 9/13/17 ms prima; con Hosting `ab3091a` 10,3 %, 6–7/9/12 ms in due prove.

- Cause misurate: `backdrop-filter: blur(22px)` della barra superiore e della pillola (solo nella WebView Android) sopra lo sfondo animato, ricalcolato a ogni frame. Senza sfocatura i frame oltre il budget durante i cambi scendevano da 31 a 6 % nella prova a variabili isolate; senza sfondo animato al 25 %. La release 1.0.0 sull'archivio Avanzata del proprietario dava 34 % e p90 13 ms.
- A riposo il canvas Particelle fa disegnare circa 120 frame al secondo (0 con lo sfondo fermo): costo continuo di batteria, corretto il 24 dicembre con il limite di 30 fotogrammi al secondo e l'arresto a riposo (`backgroundPace`). L'arresto è facoltativo (`backgroundIdleStop`), acceso di base dal 27 dicembre: senza, a riposo su Pixel 8 restava occupato circa l'85% di un core. Chi aveva già preferenze salvate conserva il valore precedente.
- Il 20 dicembre restavano il ricalcolo delle pagine nascoste in `Activity`, l'indicatore della pillola animato in JS e le misure `onLayout`. Corretti il 23 dicembre il primo e quasi tutte le ultime, come segue. L'indicatore resta in JS.

### Pagine nascoste e icone (23 dicembre 2026)

Pixel 8, app di debug, Standard con 862 spese sintetiche, build demo non minificate, 16 tocchi reali per prova (`adb input tap`). Due prove per versione, in ordine speculare.

| Misura | Prima | Pagine e icone | Anche indicatore CSS (scartato) |
| --- | --- | --- | --- |
| Tocco → pagina selezionata, mediana | 70 / 67 ms | 58 / 52 ms | 57 / 55 ms |
| Tocco → pagina selezionata, massimo | 90 / 87 ms | 64 / 72 ms | 61 / 68 ms |
| Script per cambio | 124 / 130 ms | 108 / 101 ms | 64 / 68 ms |
| Fotogrammi, 99° percentile | 11 / 16 ms | 11 / 15 ms | 28 / 26 ms |
| Fotogrammi da almeno 16 ms (su circa 1.750) | 2 / 21 | 1 / 14 | 102 / 65 |

- `Sections` si ridisegna a ogni cambio di pagina. Uscite e Backup sono elementi in `useMemo` (`outgoings`, `backupPage` in `Workspace.tsx`): cambiano solo con i propri dati, anche da nascoste. Un elemento o una funzione creati al momento tra le loro dipendenze riportano il ricalcolo.
- Le icone (`SvgImage` in `SvgIcon.tsx`) sono un solo `<img>`. `Image` di react-native-web registra sempre `onLayout`: al ritorno su Uscite rimisurava oltre cento icone.
- **Indicatore in CSS provato e scartato.** Una transizione su `transform` con la stessa molla dimezza lo script, ma da sola aggiunge i fotogrammi lenti della tabella. Non li tolgono né `will-change: transform` né lo spostamento in pixel. La causa nel compositore non è accertata. In Chromium sul computer la stessa modifica sembrava solo un guadagno: provare sul telefono ogni animazione spostata in CSS.

### Risposta al tocco (25 dicembre 2026)

Pixel 8 (Android 17, 120 Hz, WebView 159), app di debug, 1.012 spese sintetiche, 15 cambi per prova, tre prove per versione. Metodo, emulatore e limiti nel [rapporto](../reports/qa/prestazioni-2026-12-25.md).

| Mediana | Prima | Dopo |
| --- | --- | --- |
| Tocco → destinazione segnata | 57 / 54 / 56 ms | 41 / 37 / 42 ms |
| Tocco → la nuova pagina compare | 57 / 54 / 56 ms | 62 / 63 / 64 ms |
| Tocco → pagina oltre il 50% di opacità | 225 / 224 / 223 ms | 62 / 65 / 67 ms |
| Pagina sotto il 50% di opacità | 175 / 179 / 175 ms | 0 ms |
| Fotogrammi oltre la scadenza (su circa 1.150) | 29 / 22 / 5 | 19 / 17 / 6 |

- `useMarked` (`AppShell.tsx`) usa `useOptimistic`: si ridisegna solo la navigazione, il segno decade quando la pagina è pronta. `onSelect` resta fuori dalla transizione perché chiude anche gli schermi aperti.
- `Animated.View` sul web disegna ogni fotogramma con un render React sincrono, che rimandava il render della pagina. Indicatore e pulsante Nuova spesa scrivono gli stili sul nodo (`useFrameStyle`). La molla resta in JS.
- `usePreparedPages` disegna nascoste Uscite, Analisi, Fondi e Liste a pagina ferma, da 0,15 s dopo l'avvio, una ogni 0,05 s (dal 29 dicembre; prima 1,5 s e 0,4 s). Nel video del proprietario Uscite, toccata 0,7 s dopo la comparsa del modulo, non era ancora pronta e restava ferma 142 ms. In Chromium con CPU 4×, tocco 0,6 s dopo il modulo, mediana di 5: Uscite da 610 a 203 ms, Analisi da 346 a 157 ms, comparsa del modulo invariata (1.449 e 1.451 ms).
- Prima visita sul telefono (29 dicembre, Pixel 8, app di debug 1.0.22, Standard con 329 spese sintetiche, avvio a freddo e tocco `adb` 0,7 s dopo il modulo, mediana di 4 per versione alternate). Pochi fotogrammi dopo la comparsa la grafica si ferma: nella traccia la GPU compila gli shader (`VulkanCreateGraphicsPipelines`). L'orologio dell'animazione intanto correva e la pagina saltava. Ora, solo alla prima visita e su telefono, `AppShell` avvia l'ingresso a pausa finita, o dopo 100 ms. Salto dell'animazione: Uscite da 142 a 25 ms, Analisi da 67 a 8 ms. Comparsa di Uscite da 247 a 111 ms, fine dell'ingresso invariata (432 e 448 ms). La pausa resta (131 ms), ma a pagina ferma. Provato e scartato: animare prima, di nascosto, la pagina iniziale per compilare gli shader (pausa da 138 a 107-115 ms).
- Fluidità dopo la pubblicazione di `f3352ee` (stesso telefono e dati, tocchi e scorrimenti `adb`, `dumpsys gfxinfo`, 4 giri della versione nuova e 3 di quella precedente). Fotogrammi in ritardo, nuova e precedente: prime visite 2,0-2,7% e 1,4-2,1%, visite successive 0,3% e 0,5-0,8%, Uscite in scorrimento 0,3-0,5% in entrambe, Analisi 0-3,4% e 0,5-3,4%, menu account 0,5-5,7% e 1,0-1,9%. Intervallo massimo tra fotogrammi: 79-86 ms alle prime visite, al più 38 ms in visite successive e scorrimenti, 47-54 ms nel menu (45-46 ms prima).
- Menu account (29 dicembre, stesso telefono e dati): `TopPanel` veniva costruito a ogni apertura. Ora su telefono si prepara nascosto 0,9 s dopo l'avvio (`Activity`) e resta pronto anche da chiuso, senza `role="dialog"`. Da 600 dp in su si monta all'apertura: lì può aprirsi sopra una schermata, e un livello creato prima finirebbe sotto. Prima apertura, 4 avvii a freddo alternati per versione: intervallo massimo tra fotogrammi da 46-50 a 34-41 ms. Fotogrammi in ritardo senza differenze chiare (1-4 e 1-6). Aperture iniziali di Uscite e Analisi senza peggioramenti rilevanti.
- Shader pronti prima della visita (29 dicembre, `src/theme/pageWarmup.ts`, stesso telefono e dati): solo su telefono, appena Uscite e poi Analisi sono preparate, una loro copia inerte e all'1% di opacità viene disegnata per 100 ms con il movimento d'ingresso, poi rimossa. Un tocco o un tasto la interrompe, oltre 1.500 nodi non si fa. Conta il contenuto della pagina: animare la sola pagina iniziale non bastava. Compilazione dopo il tocco da circa 120 a 15 ms. Tocco 0,7 s dopo il modulo, mediana di 3 avvii per versione: fermo massimo di Uscite da 101 a 26 ms, di Analisi da 54 a 37 ms, fine dell'ingresso da 372 a 247 ms e da 329 a 203 ms. Con il tocco a 0,25 s: 101 e 30 ms per Uscite. A shader pronti `AppShell` non aspetta più la pausa. Costo a pagina ferma: 8-31 ms per copia, e la compilazione avviene lì.
- Anello di Analisi (29 dicembre, stesso metodo): `DonutChart` disegna solo dopo aver misurato la larghezza, quindi la pagina nascosta e la sua copia non lo contengono, e i suoi shader (circa 26 ms) fermavano l'ingresso a metà. La copia di Analisi ha un anello di prova (`donutSample`) con le stesse parti e dimensioni: se cambia il disegno del grafico, aggiornarlo. Mediana di 3 avvii per versione: salto dell'animazione da 33 a 8 ms, fermo massimo da 36 a 21 ms.
- Misura ripetibile: `node scripts/measure-navigation.mjs DIST BACKUP.json`. Il backup deve avere spese nel mese corrente, altrimenti Uscite e Analisi sono vuote.

### Filtri e dettaglio (25 dicembre 2026)

Chromium headless, CPU 4×, 412×915, 1.012 spese sintetiche. Mediane di 5 aperture per Filtri.

| | Prima | Dopo |
| --- | --- | --- |
| Filtri, tocco → movimento (apre / chiude) | 219 / 130 ms | 112 / 108 ms |
| Filtri, intervallo medio tra i fotogrammi (apre / chiude) | 29 / 27 ms | 16 / 16 ms |
| Filtri, fotogramma peggiore (apre / chiude) | 51 / 37 ms | 22 / 19 ms |

Pixel 8 a 120 Hz, WebView dell'app di debug, stessi dati. Tre giri per versione in ordine speculare, mediana di 6 aperture per giro (la prima è a parte).

| | Prima | Dopo |
| --- | --- | --- |
| Filtri, tocco → movimento, apre | 101 / 100 / 108 ms | 50 / 45 / 43 ms |
| Filtri, prima apertura | 176 / 104 / 121 ms | 60 / 73 / 64 ms |
| Filtri, tocco → movimento, chiude | 90 / 86 / 83 ms | 73 / 67 / 62 ms |
| Intervallo medio tra i fotogrammi della pagina, tutti | 8,2-8,4 ms | 8,2-8,4 ms |
| Fotogrammi in ritardo per Android, apertura Filtri (mediana) | 0 / 0 / 1,5 | 3 / 1,5 / 2,5 su circa 70 |

Sul telefono il guadagno è la risposta dei Filtri. Il movimento era già a 120 Hz. I pochi fotogrammi in ritardo in più per Android non hanno una causa accertata: sono sparsi e una prova separata ne ha contati 8 contro 4 in 16 movimenti.

- `SlidingPanel`: il layout cambia una volta, poi si muovono solo trasformazioni. Prima l'altezza animata faceva ridisegnare la pagina a ogni fotogramma. Curva e durate restano quelle di `Disclosure` (`gentle`). Chi lo usa deve stare in una colonna, senza spazio attorno al pannello.
- Lo stato aperto o chiuso vive in `FiltersPanel`: il tocco non ridisegna la lista. Le righe chiuse sono già disegnate, nascoste, e si aggiornano a pagina ferma, così la ricerca non le ricalcola a ogni lettera.
- Dettaglio: rendere `inert` la pagina coperta solo a fine scorrimento dava 66 → 50 ms in Chromium e nessun vantaggio misurabile sul Pixel 8 (50 / 58 / 55 → 48 / 52 / 48 ms). Annullato: per mezzo secondo lasciava la pagina ai lettori di schermo. Restano due calcoli in meno all'apertura, `findScroller` e un secondo render.

## Volumi di dati

Audit del 29 novembre 2026 con dati sintetici (100–50.000 spese, [fixture](testing/README.md)). Misure in emulazione: build di produzione demo, modalità Standard, Chromium headless 412×915 (DPR 2,625), CPU 4×, rendering software, import dall'interfaccia. Numeri in ms dal tocco allo stato visibile per due fotogrammi. Non sono misure su Pixel 8.

Procedura: `node --experimental-strip-types scripts/generate-volume.ts DIR`, build con `EXPO_NO_DOTENV=1 EXPO_PUBLIC_NUMMO_BACKEND=emulator npx expo export --platform web --output-dir DIST`, poi `node scripts/measure-volume.mjs DIST DIR/nummo-volume-7515.json --runs 2 [--out F] [--vp 390x844] [--lang en] [--shots DIR] [--profile passo] [--trace passo]`. DIST e DIR fuori dal repository. Funzioni di dominio: `node --experimental-strip-types scripts/bench-data.ts`.

Cause trovate e correzioni:

- "Mostra transazioni" di "Altre categorie" montava tutte le righe: con 3.769 righe 18,3 s di thread principale (script 12,8 s, stili 3,0 s, layout 2,4 s), 68.774 nodi, heap 249 MB, pause di scorrimento fino a 1,3 s. Ora `WindowedList` ([Interfaccia](interfaccia.md#aspetto-controlli-e-feedback)), anche per Storico dei pagamenti e Tutte le operazioni.
- L'import rifiutava file oltre 5 MB, cioè backup di Nummo oltre circa 8.000 spese. Ora 64 MB.
- `fundMonth` rifaceva per ogni fondo, fino a tre volte, il raggruppamento di tutte le spese, l'espansione della storia e l'ordinamento delle voci. Ora raggruppamento ed espansione una volta per archivio e giorno (`WeakMap` legate agli array) e somme senza ordinare.
- `rankMerchants` ricalcolava data e peso per ogni spesa: ora una volta per data.
- `isValidDate` e `isUtcTimestamp` creavano un `Date` per ogni record letto: ora controllo aritmetico equivalente (`tests/dateValidation.test.ts`).

Risultati identici: panoramiche dei fondi, saldi, voci e classifica esercenti confrontati in profondità con la versione precedente su 240 mesi, a 7.515 e 50.000 spese.

| Misura (CPU 4×) | 7.515 prima | 7.515 dopo | 50.000 dopo |
| --- | --- | --- | --- |
| Altre categorie, apertura | 19.410 | 268 | 294 |
| Altre categorie, nodi DOM / heap | 68.774 / 249 MB | 2.374 / 40 MB | 2.374 / 70 MB |
| Scorrimento a 100 px per fotogramma, 2 s | 3 fotogrammi, pausa max 1.035 | 85, max 67 | 76, max 117 |
| Analisi / Fondi, seconda apertura | 664 / 866 | 442 / 452 | 463 / 496 |
| Import con unione | 2.863 | 3.707 | 10.989 |
| Ricarica fino alla navigazione, seconda | 1.373 | 1.301 | 1.552 |

Prima delle correzioni 10.000, 25.000 e 50.000 spese non erano importabili. In Node, CPU desktop, 7.515 → 50.000 spese: fondi su archivio appena cambiato da 57/332 a 14/76 ms, esercenti da 20/130 a 3/20 ms, lettura e validazione delle spese da 72/438 a 36/207 ms.

Limiti rimasti:

- In Uscite la finestra limita le righe montate, mentre ricerca, filtri e riepiloghi continuano a elaborare le spese pertinenti. La chiave normalizzata di ogni nome resta in memoria e l’elenco segue il campo con `useDeferredValue`: con 50.000 spese e CPU 4× la lettera appare in 25–40 ms invece di 180–400 (Chromium, 25 dicembre).
- In Standard una scrittura aggiorna solo le righe cambiate (`patchRecords` in `localStore.ts`), poi si ricalcolano i derivati del workspace: a 50.000 spese un salvataggio passa da 2,2–3,0 s a circa 0,27 s in Chromium. L'object store si rilegge per intero con oltre 500 modifiche, durante una lettura già in corso, dopo l'avviso di un'altra scheda o senza BroadcastChannel. In Avanzata ogni snapshot rivalida tutti i documenti.
- L'export del backup passa al ponte Android come stringa unica (circa 29 MB a 50.000 spese).
- Fluidità e memoria sul Pixel 8 con 7.515 e 30.000 spese sono nell'[audit Android](../reports/qa/audit-android-2026-12-24.md#prestazioni). Resta da misurare la batteria. Il [cambio pagina](#cambio-pagina) è misurato con meno di 900 spese.


### Uscite con righe a finestra

Confronto sullo stesso backup sintetico da 10.000 spese, in Standard, Chromium headless 412×915, CPU 4×. Tre aperture
per build, da `dbafe33` alla versione con righe a finestra. La prima pagina mantiene 50 risultati e disegna 24 schede
nel viewport di prova. Si mantengono intestazioni mensili, conteggi e "Mostra altre spese".

| Misura Uscite | Prima | Con finestra |
| --- | ---: | ---: |
| Apertura, mediana | 1.598 ms | 1.367 ms |
| Apertura, intervallo | 1.598–3.002 ms | 1.234–2.336 ms |
| Script, mediana | 845 ms | 664 ms |
| Nodi DOM a schermata aperta | 1.530 | 973 |

Aggiungere `--check-expenses` al benchmark per provare salto, apertura del dettaglio, ritorno del focus, caricamento
della seconda pagina e ricerca con intestazioni mensili. Le misure si riferiscono al profilo emulato.

In Analisi, Chromium a 390×844 con 1.285 transazioni sintetiche mostrava una fascia vuota alla prima rilevazione di ognuno dei quattro salti Home/End. Montando la destinazione insieme al salto, le righe risultano visibili già al ritorno del comando. Verificato anche con 10, 100, 1.000, 5.000 e 10.000 righe. La griglia di prova monta al massimo 32 righe, compreso il margine per lo scorrimento manuale. La CPU rallentata 4× rende più evidente il costo di preparazione sincrona delle righe. Il conteggio delle righe riguarda il DOM e la prova non misura la memoria nativa.


### Caricamento separato di Avanzata

L’export web di Metro separa `AdvancedRoot` e l’SDK Firebase dall’entrypoint. Standard scarica solo l’entrypoint.
Una sessione Avanzata salvata avvia subito la richiesta del file aggiuntivo. Il primo accesso ad Avanzata scarica
circa 213 kB Brotli di JavaScript aggiuntivo.

Confronto da `d014a80`, tre avvii a freddo per build in Standard, Chromium headless sullo stesso server locale
Brotli. Profilo mobile 412×915, CPU 4× e download simulato a 1,6 Mbit/s. Le metriche descrivono il laboratorio.

| Misura | Prima | Con caricamento separato |
| --- | ---: | ---: |
| JavaScript iniziale, Brotli | 597.938 byte | 393.424 byte |
| LCP mobile, mediana | 4.324 ms | 3.228 ms |
| Navigazione disponibile su mobile, mediana | 5.943 ms | 4.780 ms |

Benchmark da ripetere con `node tests/audit/browser.mjs DIST 3`.
`NUMMO_AUDIT_SPLIT=1 node tests/audit/browser.mjs DIST 1` verifica che Standard non richieda il file aggiuntivo,
che la scelta di Avanzata lo carichi e che un errore di rete lasci accessibile il selettore delle modalità.
