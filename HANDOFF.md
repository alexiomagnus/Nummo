# HANDOFF — Nummo

Riallineato il 28 novembre 2026 (notte, su richiesta). Le sezioni datate del 28 novembre, che si contraddicevano tra loro, sono in
`docs/handoff-archive.md` (in testa); per le regole stabili vale `AGENTS.md`, per il comportamento il codice.

## Stato corrente

- `main` a `5207b30` (campi, pulsanti e interruttori opachi; HANDOFF riallineato), pubblicato con `deploy:hosting` su `nummo-6b6e2` il 28 novembre notte («Deploy complete!», solo Hosting, Rules invariate, nessuna nuova APK).
- App Android **0.3.21** (versionCode 24, release `android-v0.3.21`, solo numero di versione); ultima modifica nativa nella 0.3.19 (`showKeyboard`), tastiera animata nella 0.3.18.
- `npm run check` eseguito il 28 novembre notte prima delle modifiche sotto: OK, test 632/632, `build:demo` riuscito. `test:emulator` non rieseguito (nessuna modifica a dati o Rules).
- **Nulla del 28 novembre è stato provato sul telefono** né visto a schermo, salvo dove indicato nell'archivio (misure in Chromium headless ed emulatore Android).

## Campi, pulsanti e interruttori opachi — 28 novembre 2026 (notte)

Su richiesta (screenshot di Modifica spesa, Uscite, Analisi, Nuova lista, Nuovo fondo; buono il dettaglio della spesa, con le schede opache):
l'animazione dello sfondo si vedeva **dentro** i campi con contorno. Ora i campi sono opachi:
- tolta da `GlobalStyle.tsx` la regola `[data-testid='text-input-outline'] { background-color: transparent }` (in uso dal 26 novembre): Paper riempie
  il riquadro col `background` del tema, lo stesso colore della tacca dell'etichetta (pagina, scheda di `ListGroup`, pannello desktop, foglio), quindi la tacca coincide;
- il campo di `MenuSelect` (filtri Fondo, Categoria, Ordina, Periodo, Grafico…), che non è un `TextInput` Paper, ha `backgroundColor: colors.background`.
- poi, su richiesta, anche i pulsanti con contorno (`Button` di `components/Button.tsx`: `buttonColor` = `background` del tema con `mode="outlined"`, salvo un colore esplicito; da disabilitati Paper li lascia trasparenti) e le righe `SwitchRow` fuori da una scheda (es. Saldo iniziale, Ricarica e Budget di Nuovo fondo; dentro una scheda, `useInCard`, resta il fondo della scheda).
`AGENTS.md` («Linguaggio vetro») aggiornato. `npm run check` OK (632/632); commit `5207b30`, pubblicato. Da vedere a schermo (anche tema chiaro, AMOLED e pannello desktop).

## Comportamento attuale delle parti cambiate più volte il 28 novembre

- **Aggiornamenti dell'app Android**: controllo a ogni avvio, `UpdateDialog` subito sopra l'app se c'è una release più recente, **non obbligatorio** («Più tardi» e Indietro lo chiudono, ricompare alla riapertura). La modalità `required` e la sua «valvola» sono tolte. Da verificare sul telefono l'ordine rispetto allo schermo di blocco.
- **Pannelli di scelta** (`ChoiceScreen`): su smartphone si aprono a metà e alti quanto le righe; si aprono interi solo quelli con `whole`: Categoria di Nuova spesa/modifica, filtro Categoria di Uscite e Abbonamenti (icona `tag`), «Categoria predefinita» di Nuova/Modifica lista, «Modello», «Fuso», categorie preferite («Nuova spesa», «Nuove liste»), «Animazione dello sfondo». Fondo e Template **non** sono interi.
- **Ombre**: nessuna sopra i bordi di pannelli, schermi e fogli (`liftShadow`/`flatShadow` vuote); resta il velo. Pannelli con `fitPeek`: l'osservatore aspetta la fine delle animazioni (niente scatto a metà molla).
- **Vetro**: schede (`glassColors`) e pannello desktop opachi; barre e pillola sfocate solo nell'app Android, opache nel browser. Ora anche i campi (sezione sopra).
- **Tastiera**: Nuova spesa **non** apre la tastiera da sola (`androidShowKeyboard` e il metodo `showKeyboard` restano, non usati); Nuova lista e Nuovo fondo nemmeno. Su smartphone gli schermi (`ScreenLayer`) sono `rootFull` (100 % di `#root`) e seguono il viewport nello stesso fotogramma (misurato su emulatore). App 0.3.18+: padding della tastiera fotogramma per fotogramma (`WindowInsetsAnimation.Callback`).
- **Liste**: Nuova lista, Modifica lista e Modifica prodotto sono schermi con Indietro (non più fogli). Pagina «Liste» disattivabile (`listsEnabled`, accesa di base).
- **Nomi**: destinazione e titolo «Uscite», prima vista a segmenti «Spese», interruttore «Abbonamento» (ex «Ricorrente»).
- **Impostazioni**: gruppo «Visualizzazione» (scala dell'interfaccia, non su desktop; icona dell'app) con «Reimposta | Applica» animati (`ApplyBar`, nessun dialogo); «Animazione dello sfondo» come riga (`row` di `MenuSelect`).
- **Notifiche**: «Altra ora» con interruttore (spento: «Ora» attenuata e `inert`).

## Da provare sul telefono (app 0.3.20)

1. Campi opachi su tutte le pagine (dopo la pubblicazione).
2. Schermata di aggiornamento all'avvio, «Più tardi», ordine con lo schermo di blocco.
3. Tastiera: schermi (Nuova lista, Modifica spesa) che la seguono senza ritardo; se il ritardo resta, la causa è nativa (relayout della WebView a ogni fotogramma, 0.3.18).
4. Pillola e FAB sopra la maniglia dei gesti (0.3.15+), titolo della fotocamera sotto la barra di stato.
5. Pannelli a metà e interi, trascinamento senza scatti; checklist delle liste con spunta immediata.
6. Cambio tema a cerchio (animazioni dello sfondo in pausa durante la rivelazione).

## Release 0.3.21 — 28 novembre 2026 (notte)

versionCode 24, `0.3.21`, **solo il numero di versione** (nessuna modifica nativa); il sito era già pubblicato (`5207b30`). APK firmato `nummo-0.3.21.apk` (SHA-256 `2ad0864a…25e225`, certificato `00b1c85c…0fcf` = quello della 0.3.20, verificato con `apksigner`), release GitHub `android-v0.3.21`. Chi ha la 0.3.20 vede la schermata di aggiornamento (non obbligatoria) alla prossima apertura. Non provata sul telefono.

## Barra in alto trasparente in cima alla pagina (browser e PWA) — 28 novembre 2026 (notte)

Su segnalazione (screenshot della PWA): la barra in alto, opaca fuori dall'app Android, tagliava i cerchi dello sfondo con una linea netta. Ora su smartphone, fuori dall'app Android, è trasparente finché la pagina è in cima e si riempie del colore di sfondo (livello con opacità 0 → 1, `fadeTransition`, istantaneo con movimento ridotto) appena lo scroll supera il padding superiore della pagina, cioè quando il contenuto le passa sotto (`scrolledUnder`/`watchScroll` in `AppShell.tsx`). Nell'app Android resta il vetro sfocato; da medium invariato. Provato in Chromium headless (390×520, tema scuro, Standard, Analisi): in cima livello a 0 e cerchio intero sotto «Nummo», a 200 px livello a 1, di nuovo 0 tornando su. `npm run check` OK (632/632). Non provato sulla PWA del telefono. Committato, pushato e pubblicato con `deploy:hosting` su `nummo-6b6e2` (solo Hosting, nessuna nuova APK).

## «Altra ora»: l'evidenziazione al passaggio del mouse segue il contorno — 28 novembre 2026 (notte)

Su segnalazione (screenshot, desktop). Causa: il `StateLayerPressable` dell'intestazione con interruttore di `OptionRow` (`ActionList.tsx`) stava dentro il padding della scheda (16 sopra e ai lati), quindi il riquadro grigio era più piccolo della scheda e non ne seguiva gli angoli. Ora `optionToggle` annulla quel padding con margini negativi e lo restituisce all'interno: l'evidenziazione copre la scheda da bordo a bordo (si ferma sopra il campo «Ora»), ritagliata dagli angoli della scheda; il layout non si sposta. Misurato in Chromium (1280×900): il pulsante combacia con la scheda al bordo di 1 px; verificato a vista con il mouse sopra. È l'unico `OptionRow` con interruttore. `npm run check` OK (632/632); pubblicato con `deploy:hosting` (solo Hosting, nessuna nuova APK).

## «Altra ora»: il campo «Ora» 8 più in basso — 28 novembre 2026 (notte)

Su richiesta (screenshot): sotto l'intestazione con interruttore di `OptionRow` il controllo (il campo «Ora») ha 8 di spazio in più (`optionBelowToggle`, `marginTop: spacing.sm`), 20 in tutto invece di 12; l'evidenziazione dell'intestazione resta a filo con la scheda. Solo `OptionRow` con `toggle`, cioè solo «Altra ora». Misurato in Chromium (scheda da 142 a 150 px). `npm run check` OK (632/632); pubblicato con `deploy:hosting` (solo Hosting).
