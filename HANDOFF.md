# HANDOFF — Nummo

Riallineato al checkout del 28 novembre 2026. Le sezioni datate del 28 novembre, che si contraddicevano tra loro, sono in
`docs/handoff-archive.md` (in testa); per le regole stabili vale `AGENTS.md`, per il comportamento il codice.

## Stato corrente

- Il codice su `main` è a `e7af81d`, allineato al riferimento locale `origin/main`. L’ultimo deploy Hosting documentato su `nummo-6b6e2` è quello di `5207b30`, il 28 novembre notte (solo Hosting, Rules invariate). Lo stato live non è stato verificato durante l’audit.
- App Android **0.3.21** (versionCode 24, release `android-v0.3.21`, solo numero di versione); ultima modifica nativa nella 0.3.19 (`showKeyboard`), tastiera animata nella 0.3.18.
- `npm run check` eseguito su `e7af81d`: TypeScript OK, test 632/632, `build:demo` riuscito. `test:emulator` non rieseguito (nessuna modifica a dati o Rules).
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
- **Notifiche**: «Altra ora» è una sezione propria sotto «Orario delle notifiche»: scheda con l'interruttore («Usa un'ora diversa», `ToggleRow`) e scheda con il campo «Ora» (spento: attenuato e `inert`).

## Da provare sul telefono (app 0.3.21; aggiornamento dalla 0.3.20)

1. Campi opachi su tutte le pagine (dopo la pubblicazione).
2. Schermata di aggiornamento all'avvio, «Più tardi», ordine con lo schermo di blocco.
3. Tastiera: schermi (Nuova lista, Modifica spesa) che la seguono senza ritardo; se il ritardo resta, la causa è nativa (relayout della WebView a ogni fotogramma, 0.3.18).
4. Pillola e FAB sopra la maniglia dei gesti (0.3.15+), titolo della fotocamera sotto la barra di stato.
5. Pannelli a metà e interi, trascinamento senza scatti; checklist delle liste con spunta immediata.
6. Cambio tema a cerchio (animazioni dello sfondo in pausa durante la rivelazione).

## Release 0.3.21 — 28 novembre 2026 (notte)

versionCode 24, `0.3.21`, **solo il numero di versione** (nessuna modifica nativa); il sito era già pubblicato (`5207b30`). APK firmato `nummo-0.3.21.apk` (SHA-256 `2ad0864a…25e225`, certificato `00b1c85c…0fcf` = quello della 0.3.20, verificato con `apksigner`), release GitHub `android-v0.3.21`. Chi ha la 0.3.20 vede la schermata di aggiornamento (non obbligatoria) alla prossima apertura. Non provata sul telefono.

## Barra in alto sempre piena nel browser; sfondo predefinito «Particelle» — 28 novembre 2026 (sera)

Su richiesta (screenshot della PWA): la barra trasparente in cima (commit `4e32fb0`) è **annullata**; nel browser e nella PWA la barra in alto è di nuovo sempre piena (`colors.background`), nell'app Android resta il vetro sfocato. Poiché la barra piena taglia i cerchi con una linea netta, il predefinito di «Animazione dello sfondo» è ora **Particelle** (`defaultBackground` in `theme/background.ts`, usato da `defaultPreferences` e dal ripiego di `parseBackground`; una scelta già salvata resta). I cerchi restano selezionabili. `npm run check` OK (632/632). Modifiche committate in `5d4088f` e ordine finale dello sfondo ripristinato in `e7af81d`. Pubblicazione e resa a schermo da verificare.

## «Altra ora» in due sezioni; «Particelle» prima nella lista — 28 novembre 2026 (sera)

Su richiesta (screenshot): «Altra ora» non è più una scheda con l'interruttore dentro `OptionRow`, ma un `ListGroup` a sé (icona matita) con due schede, `ToggleRow` e `RowBody` con il campo «Ora». Il supporto `toggle` di `OptionRow` e i suoi stili (evidenziazione a filo, spazio sotto) sono rimossi: le due sezioni «Altra ora» precedenti non valgono più. «Animazione dello sfondo»: prima «Particelle», poi (stessa sera, su richiesta) poi **«Anelli» prima voce e predefinita**, infine di nuovo **«Particelle» prima voce e predefinita** (`backgrounds` e `defaultBackground` in `theme/background.ts`; ordine: Particelle, Anelli, Cerchi, Spazio, Neve, Nessuna; una scelta salvata resta). `npm run check` OK (632/632).

## Tastiera e transizioni degli schermi — verifica locale del 28 novembre

Dopo i due filmati Android, il canvas dello sfondo conserva le posizioni durante il resize e ridimensiona il bitmap dopo 100 ms di stabilità. Gli schermi interi su smartphone seguono la tastiera via CSS senza aggiornare lo stato del riquadro a ogni resize. La copia animata in chiusura conserva il bitmap dello sfondo. Check superato (632 test e build demo). In Chromium a 390×844 verificati Importo, Nuova lista e il percorso Uscite → Modifica spesa → Categoria. Nel test dell’editor con tastiera simulata in sei passi la radice ha seguito il viewport e i campi sono rimasti visibili. Rilevati sei task da 51–54 ms. Fluidità da verificare nella WebView su telefono.
