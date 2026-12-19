# App Android: architettura, tastiera e piano di miglioramento

Decisione del 20 dicembre 2026: resta la WebView (opzione A). La migrazione a React Native nativo non è giustificata dai problemi misurabili, che dipendono dalla pipeline della tastiera e non dalla WebView. Si riconsidera solo se, dopo le fasi sotto, le misure su Pixel 8 restano sotto soglia.

## Architettura

- L'APK è una WebView del sito pubblicato (`MainActivity.kt` carica `BuildConfig.NUMMO_URL`). Il bundle RN Web gira nel Chromium della WebView. Le correzioni web arrivano a tutti gli APK senza nuovo rilascio.
- Kotlin (circa 1.400 righe, senza AndroidX) gestisce finestra edge-to-edge, inset e IME, colore delle barre, splash, il ponte `prompt()` con controllo dell'origine (`NummoBridge.kt`), vibrazione, biometria, file, fotocamera, icone, accesso Google (`GoogleSignIn.kt`), promemoria (`Reminders.kt`), aggiornamenti (`Updater.kt`) e Indietro.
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

- **Fase 0, misura di riferimento.** Pixel 8 con la 0.3.35: trace Perfetto e Performance da `chrome://inspect`, 10 cicli in Nuova spesa, Nuova lista e un foglio. Metriche: frame persi, p95 dei frame, long task, layout per animazione, tempo alla stabilità. Richiede `adb` e il telefono. Da fare.
- **Fase 1, solo web.** Pubblicata su Hosting il 20 dicembre (`4136951`), da provare sul telefono:
  - `markViewportMoving` (`src/theme/viewport.ts`) mette `data-viewport-moving` sul documento dal primo cambio di altezza fino a 200 ms dopo l'ultimo. Canvas (`Orbs.tsx`) e orb CSS si fermano nel frattempo.
  - `useFormFloor` (`AppDialog.tsx`) esegue `flushSync` solo quando il pavimento cambia, invece che a ogni evento.
  - `ScreenLayer` non rende i fogli con aggancio quando la cornice misurata non cambia.
  - Restano alla Fase 2 la variabile di altezza e l'osservatore unico. Tutta l'app sta dentro `#root`, quindi spostare la variabile non riduce il ricalcolo: lo elimina solo la fine dei ridimensionamenti per frame. I doppi eventi pesavano solo nei punti corretti sopra.
- **Fase 2, protocollo IME nella shell** (APK `1.0.0`). In apertura la WebView resta a piena altezza e si restringe una volta sola a `onEnd`; in chiusura si allarga una volta sola a `onStart`. A `onStart` Kotlin invia un messaggio con altezza finale, durata e curva; la pagina anima con transform CSS solo gli elementi ancorati in basso. Kotlin diventa l'unica fonte dello stato tastiera nell'APK; le euristiche restano per browser e APK precedenti, scelte in base ai metodi del ponte.
- **Fase 3, ponte asincrono.** `WebView.createWebMessageChannel` e `postWebMessage` (API di piattaforma, senza AndroidX), con controllo dell'origine e ripiego su `prompt()`. Vibrazione senza risposta, file in blocchi.
- **Fase 4, verifica e rilascio.** Confronto con la Fase 0; obiettivo indicativo sotto il 5 % di frame persi a 120 Hz e nessun layout per frame.

## Versione 1.0.0

- `versionName` `1.0.0`, `versionCode` 39, tag `android-v1.0.0`, stessa chiave e `applicationId`. Allineare `package.json` e `app.json`.
- Artefatto `Nummo-1.0.0.apk`. `src/domain/appUpdate.ts` cerca oggi `nummo-${version}.apk`: pubblicare prima su Hosting un bundle che accetti entrambi i nomi, anche per `.sha256`. La pagina è remota, quindi anche la 0.3.35 troverà il nuovo nome. Gli APK precedenti alla 0.3.6 restano senza aggiornamento dall'app.

## Verifiche

- Unit: macchina a stati del protocollo IME e decoder dei messaggi; `markViewportMoving` in `tests/viewport.test.ts`.
- Chromium: `scripts/check-keyboard.mjs` con `--webview`, `--ios`, `--hardware`, IT/EN, 320–1280 px ([procedura](avvio-prestazioni.md#tastiera-e-ridisegni-dello-sfondo)); per la Fase 2 aggiungere il nuovo protocollo simulato.
- Compatibilità: nuovo bundle con APK 0.3.35 e precedenti, nuovo APK con il bundle attuale, aggiornamento dall'app con dati Standard e Avanzata intatti.
- Dispositivi: Pixel 8 Android 17 con gesti e tre pulsanti, emulatore Android 11, Gboard e SwiftKey, scala 75 e 125 %, temi, movimento ridotto.
- Regressioni: `npm run check`, `npm run test:emulator`, `npm run test:hybrid`.
