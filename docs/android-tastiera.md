# App Android: architettura, tastiera e piano di miglioramento

Decisione del 20 dicembre 2026: resta la WebView (opzione A). La migrazione a React Native nativo non è giustificata dai problemi misurabili, che dipendono dalla pipeline della tastiera e non dalla WebView. Si riconsidera solo se, dopo le fasi sotto, le misure su Pixel 8 restano sotto soglia.

## Architettura

- L'APK è una WebView del sito pubblicato (`MainActivity.kt` carica `BuildConfig.NUMMO_URL`). Il bundle RN Web gira nel Chromium della WebView. Le correzioni web arrivano a tutti gli APK senza nuovo rilascio.
- Kotlin (circa 1.900 righe; di AndroidX solo `androidx.credentials`, per l'accesso Google) gestisce finestra edge-to-edge, inset e IME, colore delle barre, splash, il ponte `prompt()` con controllo dell'origine (`NummoBridge.kt`), vibrazione, biometria, file, fotocamera, icone, accesso Google (`GoogleSignIn.kt`), promemoria (`Reminders.kt`), aggiornamenti (`Updater.kt`) e Indietro.
- La dimensione del carattere di Android vale anche ad app aperta: `onConfigurationChanged` aggiorna `textZoom` senza ricaricare la pagina (dalla 1.0.17). La WebView non emette eventi: chi misura il testo da sé usa `observeTextSize` (`src/theme/textSize.ts`), e chi calcola un carattere dallo spazio disponibile divide per `useTextScale` (anello di Analisi, Importo).
- Archivio Standard e cache Firestore vivono nell'origine della WebView: lo stesso `applicationId` e lo stesso URL li conservano tra le versioni.

## Cause dei problemi della tastiera

1. **Ridimensionamento a ogni frame.** `onProgress` del callback `WindowInsetsAnimation` cambia il padding della radice: la WebView cambia dimensione 60–120 volte per animazione, con layout e raster completi di Blink.
2. **Lavoro sincrono per frame nella pagina.** Ogni ridimensionamento lancia due `resize` (finestra e viewport visibile), la variabile `--nummo-viewport-height` sulla radice (ricalcolo degli stili del documento), `updateIme`, `observeVirtualKeyboard` e i render sincroni (`flushSync`) di moduli e fogli.
3. **Più fonti dello stato tastiera.** Gli inset di Kotlin convivono con le euristiche del viewport (soglia 0,8, anticipo al tocco, timer da 800 e 1000 ms). Se divergono, la navigazione riappare o i pulsanti saltano.
4. **Bande in chiusura.** Allargando la WebView, la superficie del compositor arriva un frame dopo la view.
5. **Ponte sincrono.** `prompt()` blocca il thread della pagina fino alla risposta del thread UI, anche per la vibrazione a ogni pressione. Il backup passa come stringa unica.
6. **Sfondi animati** (canvas, orb, vetro sfocato) ridisegnati durante ogni ridimensionamento.

## Alternative valutate

| | A. WebView, pipeline riprogettata | B. Moduli nativi, resto WebView | C. React Native nativo |
| --- | --- | --- | --- |
| Tastiera | Nessun layout per frame, solo transform | Nativa nei moduli | Nativa |
| Codice | Riuso totale | Due implementazioni dei moduli | Dominio riusato; 40 file con DOM, CSS globale, canvas, IndexedDB da riscrivere |
| Dati | Invariati | Invariati | Nuovo storage (SQLite escluso) e migrazione da IndexedDB; SDK Firebase JS senza cache persistente in RN |
| Aggiornamenti | Web istantaneo | Come A | Ogni correzione è un APK, o un servizio OTA |
| Costo e rischio | 2–4 settimane, basso | 6–10 settimane, medio | 3–5 mesi, alto |

## Fasi

- **Fase 0, misura di riferimento.** Fatta il 20 dicembre su Pixel 8 (Android 17, 120 Hz, Gboard, WebView 159), insieme alla verifica della Fase 2 (sezione "Misure su Pixel 8").
- **Fase 1, solo web.** Pubblicata su Hosting il 20 dicembre (`4136951`), inclusa nel bundle misurato su Pixel 8 (sezione "Misure su Pixel 8"). Resta la prova a vista:
  - `markViewportMoving` (`src/theme/viewport.ts`) mette `data-viewport-moving` sul documento dal primo cambio di altezza fino a 200 ms dopo l'ultimo. Canvas (`Orbs.tsx`) e orb CSS si fermano nel frattempo.
  - `useFormFloor` (`AppDialog.tsx`) esegue `flushSync` solo quando il pavimento cambia, invece che a ogni evento.
  - `ScreenLayer` non rende i fogli con aggancio quando la cornice misurata non cambia.
  - Restano alla Fase 2 la variabile di altezza e l'osservatore unico. Tutta l'app sta dentro `#root`, quindi spostare la variabile non riduce il ricalcolo: lo elimina solo la fine dei ridimensionamenti per frame. I doppi eventi pesavano solo nei punti corretti sopra.
- **Fase 2, protocollo IME nella shell** (APK `1.0.0`). Pubblicata il 20 dicembre (Hosting `2307dc6`, release `android-v1.0.0`) e misurata su Pixel 8 (sezione "Misure su Pixel 8"):
  - La pagina aderisce con `imeTransitions` del ponte (`enableAndroidImeTransitions`); Kotlin lo azzera a ogni caricamento (`onPageStarted`). Senza adesione (bundle precedenti) resta il ridimensionamento per frame.
  - `MainActivity.startImeTransition`: a `onStart` Kotlin invia `nummoAndroidIme(attuale, destinazione, padding, durata, curva)`. La curva è l'interpolatore dell'animazione campionato in `linear()` (25 punti); senza supporto la pagina usa `cubic-bezier(0.2, 0, 0, 1)`. In chiusura la WebView cresce una volta sola, nel callback dopo il messaggio. In apertura si restringe una volta sola a `onEnd`, quando la parte esclusa è già sotto la tastiera. `onProgress` registra solo la posizione.
  - La destinazione della tastiera arriva anche come quinto valore di `nummoAndroidInsets`, all'annuncio di Android: con l'adesione è l'unica fonte dello stato tastiera della pagina.
  - `src/theme/imeTransition.ts` calcola il sollevamento (parte della tastiera sopra la WebView) e lo applica a `[data-ime-lift]`, i fogli di `ScreenLayer`, con una transizione CSS su transform. Al ridimensionamento unico il sollevamento passa al layout nello stesso evento, senza salti. In apertura il campo attivo scorre in modo fluido sopra la tastiera di arrivo.
  - Gli schermi interi non si muovono: le azioni restano sotto la tastiera (`nextFormFloor`), la parte coperta si ritaglia solo a fine animazione.
  - I dialoghi centrati (`data-ime-center`) salgono con la tastiera di metà del sollevamento, quindi il ridimensionamento finale non li sposta. Se aprono la tastiera (`focusTextEntry`, per esempio Modifica esercente) restano invisibili ma con il focus fino al suo annuncio, al massimo 250 ms, e compaiono insieme. Come i fogli, escludono la crescita anticipata (`imeEager`). Basta il sito, con qualunque APK dalla 1.0.0.
  - Limiti: un dialogo più alto dello spazio rimasto si accorcia a fine animazione; `BottomSheet` non ha il sollevamento perché oggi tutti i selettori usano `panel`.
  - Un campo vicino alla fine di un modulo non aveva spazio per scorrere finché la WebView non si accorciava: restava coperto e poi saltava. `revealFocusedField` presta al contenitore solo lo spazio che manca (`missingScrollRoom`), con un elemento fuori dal flusso tolto 600 ms dopo la fine dell’animazione. Non usare un margine interno: sposterebbe le azioni in fondo ai moduli corti.
  - Misure in Chromium headless (`scripts/check-ime-transitions.mjs`, CPU 4×, 390×844, tastiera 330 px, un'apertura e una chiusura con Nuova lista aperta): layout da 38 a 11, script da circa 480 a 245 ms, layout da 33 a 13–16 ms, intervalli oltre 33 ms da 11–12 a 5–6. Risultati simili in inglese e a 360×640. Le misure con rendering software confrontano i due modi; la fluidità reale va misurata sul telefono.
- **Fase 3, ponte asincrono.** Misurata il 23 dicembre e non necessaria (sezione "Costo del ponte"). L'idea era `WebView.createWebMessageChannel` e `postWebMessage`, con vibrazione senza risposta, file in blocchi e ripiego su `prompt()`. Si riconsidera solo con blocchi visibili o backup abituali oltre i 16 MB.
- **Fase 4, verifica e rilascio.** Confronto con la Fase 0; obiettivo indicativo sotto il 5 % di frame persi a 120 Hz e nessun layout per frame.

## Misure su Pixel 8

Procedura: build di debug 1.0.0 (pacchetto separato, dati propri) su `http://localhost:8095` con `adb reverse`, che serve a turno il bundle di `484fc3c` (senza adesione, ridimensionamento per frame) e quello di `24a5e87` (transizioni). In Nuova spesa, 10 cicli per serie: tocco sul campo (`adb shell input tap`), un secondo, Indietro, un secondo. `dumpsys gfxinfo` per i frame dell'app, `Performance.getMetrics` via CDP sul renderer della WebView (debug remoto della build di debug). Due ripetizioni per Descrizione (tastiera testuale) e Importo (numerica): i valori sono gli intervalli.

| 10 cicli, 20 s | Ridimensionamento per frame | Transizioni 1.0.0 |
| --- | ---: | ---: |
| Frame dell'app | 1.921–2.011 | 2.426–2.458 |
| Jank (gfxinfo) | 1,6–2,6 % | 0,7–1,0 % |
| Durata dei frame p95 / p99 | 26–32 / 42–44 ms | 15–17 / 20–26 ms |
| Layout del renderer | 1.440–1.466 | 112–131 |
| Tempo di layout / stile | 259–291 / 976–1.109 ms | 33–61 / 334–407 ms |
| Script / task del renderer | 3.162–3.774 / 14.912–16.239 ms | 2.642–3.124 / 8.384–9.092 ms |

- A riposo, 20 s senza tastiera: nessun layout, circa 2.200 ms di script e 6.900 ms di task per lo sfondo animato. Al netto di questo, il lavoro del renderer dovuto alla tastiera scende da circa 8,7 s a 1,7 s per 10 cicli.
- La 0.3.35 di release con il sito pubblicato, sul campo di ricerca di Uscite: jank 1,7–2,1 %, p95 34 ms, p99 42 ms, in linea con il ridimensionamento per frame.
- Un ciclo con la tastiera vera, geometria letta a ogni frame: con il ridimensionamento per frame l'altezza visibile cambia in 8 passi in apertura e 6 in chiusura, con salti fino a 129 px e intervalli rAF p95 34 ms, massimo 84. Con le transizioni cambia due volte (fine apertura, inizio chiusura), campo attivo e "Salva spesa" non si muovono, intervalli rAF p95 9 ms, massimo 42.
- Release 1.0.0 installata con `adb install -r` sopra la 0.3.35 del proprietario: dati di Avanzata presenti e "Sincronizzato", senza nuovo accesso. Stesso campo di ricerca di Uscite: jank 0,8–0,9 %, p95 13–14 ms, p99 19–20 ms, 2.427–2.435 frame (0.3.35: 1,7–2,1 %, 34 ms, 42 ms, 1.912–1.964).
- Restano da provare a vista sul telefono i fogli (`ScreenLayer` sheet) e l'aggiornamento dall'app tramite la release GitHub.

## Costo del ponte

Misure del 23 dicembre 2026 su Pixel 8 (Android 17, WebView 159): APK di debug 1.0.0, build demo via `adb reverse`, archivio Standard vuoto. Tempo in cui `prompt()` ferma la pagina, misurato con `performance.now()` via CDP senza abilitare il dominio `Page`, che intercetterebbe i dialoghi.

| Operazione | Prove | Mediana | Massimo |
| --- | ---: | ---: | ---: |
| Vibrazione, chiamata isolata | 50 | 3,2 ms | 6,8 ms |
| Vibrazione, tocchi `adb` sulla navigazione | 24 | 3,6 ms | 7,7 ms |
| `saveFile` con backup da 4,6 MB | 3 | 98 ms | 108 ms |
| Solo trasporto, 1 MB | 5 | 25 ms | 30 ms |
| Solo trasporto, 16 MB | 5 | 262 ms | 290 ms |

- Nessuna vibrazione supera gli 8,3 ms di un frame a 120 Hz. L'intervallo massimo tra due frame nei 200 ms successivi è 8,5 ms con e senza vibrazione (25 finestre per caso).
- Il salvataggio ferma la pagina una volta sola, mentre si apre la finestra di sistema.
- Non provata la vibrazione su pagine con molti dati.

## Versione 1.0.0

- `versionName` `1.0.0`, `versionCode` 39, tag `android-v1.0.0`, stessa chiave e `applicationId`. Allineare `package.json` e `app.json`.
- Artefatto `Nummo-1.0.0.apk`. `src/domain/appUpdate.ts` accetta `Nummo-${version}.apk` e il vecchio `nummo-${version}.apk`, anche per `.sha256`. La pagina è remota, quindi anche la 0.3.35 trova il nuovo nome. Gli APK precedenti alla 0.3.6 restano senza aggiornamento dall'app.

## Versione 1.0.1

- `versionCode` 40, tag `android-v1.0.1`, artefatto `Nummo-1.0.1.apk`. Aggiunge la splash animata che segue il tema ([Avvio e prestazioni](avvio-prestazioni.md)). Il protocollo della tastiera è quello della 1.0.0.

## Fascia vuota in chiusura

- Nella 1.0.1 ogni chiusura mostrava una fascia vuota sopra la tastiera: 7 su 7 sul Pixel 8, 1–4 fotogrammi (8–35 ms), fino a 424 px su 2400. La WebView cresceva a tastiera già in movimento e disegnava la parte nuova in ritardo.
- Dalla 1.0.2 (`versionCode` 41, tag `android-v1.0.2`) la WebView cresce prima, sotto la tastiera ancora ferma. Quando il focus lascia un campo la pagina chiama `imeClosing`. Con Indietro la crescita avviene in `onPrepare` (`growBeforeKeyboard`). Se la tastiera resta aperta, un nuovo focus o 1000 ms ripristinano l'altezza.
- La pagina lo consente con `imeEager` solo senza fogli `data-ime-lift`: quelli devono essere sollevati prima della crescita, quindi conservano l'ordine della 1.0.0 e la possibile fascia. Oggi riguarda solo il foglio di stato degli abbonamenti (`StatusDialog`).
- Stessa app di debug e stesso Pixel 8, 7 chiusure per prova (4 toccando la data, 3 con Indietro): fascia in 7 su 7 senza `imeClosing`, in nessuna con.
- Release 1.0.2 con il sito pubblicato e l'archivio del proprietario: **la fascia si riduce ma resta** in 9 chiusure su 21, per 1–2 fotogrammi e fino a 224 px. Causa non accertata: probabile ritardo del thread della pagina, occupato dal contenuto più pesante.
- Dalla 1.0.3 (`versionCode` 42, tag `android-v1.0.3`) `KeyboardBackdrop` copre i fotogrammi rimasti. A tastiera appena aperta, prima che la WebView si accorci, `PixelCopy` copia la parte di finestra dietro la tastiera. In chiusura l'immagine resta sopra la WebView finché la pagina ha la nuova altezza (`innerHeight`) e `postVisualStateCallback` conferma il disegno, al massimo 1500 ms. La sola conferma può riferirsi al disegno precedente.
- App di debug sul Pixel 8, 7 chiusure per prova: 1.0.2 vuota in 7 su 7 a velocità normale e con CPU rallentata ×4; con l'immagine nessuna a ×1, ×4 e ×6 (due prove). Release 1.0.3 con l'archivio del proprietario: 0 su 14.
- Il limite deve superare quello della crescita anticipata: con la pagina occupata Android chiude la tastiera oltre 300 ms dopo `imeClosing`, e con 300 ms l'immagine spariva prima dell'uso.
- L'immagine sta solo in memoria e viene scartata a tastiera chiusa, in `onStop` e al cambio di pagina. Se la pagina scorre o cambia a tastiera aperta, per quei fotogrammi mostra il contenuto precedente. Senza immagine (copia fallita o oltre 200 ms) resta il comportamento della 1.0.2.
- **Rientro nell'app** (1.0.4, `versionCode` 43, tag `android-v1.0.4`): uscendo con la tastiera aperta Android può chiuderla senza animazione, e la WebView cresceva a vista al ritorno. Ora torna intera in `onStop` (`leaveWithKeyboard`) e resta così finché `settleReturn` sa se la tastiera c'è ancora. In quel caso l'immagine viene rifatta prima di accorciarla.
- L'immagine del rientro si scatta solo dopo che la pagina è stata disegnata e se `[data-app-lock]` è vuoto: altrimenti la pagina comparirebbe sopra il blocco. Mantenere questo ordine e lo scarto in `onStop`.
- App di debug, CPU ×4, 4 rientri con Home e Recenti: 1.0.3 vuota in 2 su 4, fino a 992 px. Con la correzione nessuna a ×1, ×4 e ×6. Con un blocco simulato la pagina non compare mai sopra di esso. Release 1.0.4 con l'archivio del proprietario: rientro pulito, ma **la chiusura successiva mostra la fascia** in 2 casi su 9 (4–5 fotogrammi, fino a 496 px), entrambi dopo Home per 1,3 s.
- **Chiusura dopo il rientro** (1.0.5, `versionCode` 44, tag `android-v1.0.5`): `returnLimitMs` di 600 ms scadeva prima della risposta della pagina lenta e l'immagine non veniva scattata. Ora 2500 ms. Al rientro Android può inoltre segnalare la tastiera aperta, chiusa e riaperta senza animazioni: ogni accorciamento passa da `captureThenShrink`, o da `shrink` quando l'immagine c'è già o va esclusa.
- App di debug sul Pixel 8, 30 chiusure dopo il rientro a ×1, ×2, ×4 e ×6: nessuna fascia, immagine sempre presente. Con il blocco simulato la pagina non compare, ma senza immagine restano circa 4 fotogrammi vuoti. Release 1.0.5 con l'archivio del proprietario: nessuna in 22 chiusure dopo il rientro, 17 delle quali dopo Home per 1,3 s.
- **Rientro con il blocco vero** (23 dicembre, app di debug 1.0.5 sul Pixel 8, Standard, esito dell'impronta simulato): 11 rientri con la tastiera aperta, 7 con "Subito" e 4 con il ritardo di 1 minuto (orologio della pagina spostato). Si blocca sempre, la tastiera si chiude, annullare l'impronta lascia bloccato. Nessuna fascia sulla schermata di blocco né nelle 8 chiusure provate dopo lo sblocco. L'immagine di `KeyboardBackdrop` non compare mai sopra il blocco.
- **Anteprima prima del blocco:** fino alla 1.0.5 al rientro si vedeva la pagina per 0,2–0,7 s, anche con "Subito". Era l'anteprima di Android, scattata all'uscita con pagina e tastiera. Dalla 1.0.6 (`versionCode` 45, tag `android-v1.0.6`) la pagina comunica `setLockEnabled` e l'app, con il blocco attivo, usa `setRecentsScreenshotEnabled(false)` (Android 13+), ricordato per l'avvio successivo. Senza anteprima restavano 2–3 fotogrammi dell'ultimo disegno della WebView: `lockCover` li copre da `onStop` finché la pagina è visibile e ridisegnata, al massimo 2 s. `askUnlocked` aspetta che la copertura sia tolta, altrimenti `KeyboardBackdrop` resta senza immagine e torna la fascia.
- Misure con la copertura, stessa app di debug: pagina mai visibile prima del blocco in 14 rientri ("Subito" e 1 minuto). Versione finale, rientro prima del ritardo: nessuna fascia in 9 chiusure. Servono sia il sito sia l'APK nuovi: un APK precedente ignora la chiamata. Elenco delle app recenti e Android 11–12 non provati.
- La finestra dell'impronta oscura `screenrecord`: per vedere la schermata di blocco nel video trattenere la richiesta `authenticate` nella pagina.
- Per misurare, colorare lo sfondo di `html` in magenta via CDP (`body` e `#root` del colore della pagina): la zona non disegnata prende quel colore. Lo sfondo della WebView non serve, e contare le righe scure scambia per fascia gli spazi vuoti della pagina.
- Un APK precedente rifiuta la prima chiamata e non riceve le altre.
- `scripts/check-ime-transitions.mjs` in modalità `legacy` può fallire per 1 px di arrotondamento delle azioni, anche sulle build precedenti: ripetere.

## Verifiche

- Unit: macchina a stati del protocollo IME e decoder dei messaggi; `markViewportMoving` in `tests/viewport.test.ts`.
- Chromium: `scripts/check-keyboard.mjs` con `--webview`, `--ios`, `--hardware`, IT/EN, 320–1280 px ([procedura](avvio-prestazioni.md#tastiera-e-ridisegni-dello-sfondo)); per la Fase 2 aggiungere il nuovo protocollo simulato.
- Compatibilità: nuovo bundle con APK 0.3.35 e precedenti, nuovo APK con il bundle attuale, aggiornamento dall'app con dati Standard e Avanzata intatti.
- Dispositivi: Pixel 8 Android 17 con gesti e tre pulsanti, emulatore Android 11, Gboard e SwiftKey, scala 75 e 125 %, temi, movimento ridotto.
- Regressioni: `npm run check`, `npm run test:emulator`, `npm run test:hybrid`.
