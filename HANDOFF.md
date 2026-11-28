# HANDOFF — Nummo

Riallineato al checkout del 28 novembre 2026. Le sezioni datate del 28 novembre, che si contraddicevano tra loro, sono in
`docs/handoff-archive.md` (in testa); per le regole stabili vale `AGENTS.md`, per il comportamento il codice.

## Stato corrente

- Il commit applicativo `1b4f316` è su `origin/main` e pubblicato su Firebase Hosting (`nummo-6b6e2`). Verificato che il sito live carichi il bundle della build pubblicata.
- App Android **0.3.23** (versionCode 26), pubblicata nella release `android-v0.3.23` con APK e checksum SHA-256. Certificato di firma uguale a quello della 0.3.22. Ultima modifica nativa nella 0.3.19 (`showKeyboard`), tastiera animata nella 0.3.18.
- `npm run check` prima della pubblicazione della 0.3.23: TypeScript, 632/632 test e build demo riusciti. `test:emulator` non rieseguito (nessuna modifica a dati o Rules).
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

## Da provare sul telefono

1. Campi opachi su tutte le pagine.
2. Schermata di aggiornamento all'avvio partendo da una versione precedente alla release disponibile, «Più tardi» e ordine con lo schermo di blocco.
3. Tastiera: verificare che Nuova lista e Modifica spesa seguano l’animazione senza ritardo. Se il ritardo persiste, misurarne la causa nella WebView sul telefono.
4. Pillola e FAB sopra la maniglia dei gesti (0.3.15+), titolo della fotocamera sotto la barra di stato.
5. Pannelli a metà e interi, trascinamento senza scatti; checklist delle liste con spunta immediata.
6. Cambio tema a cerchio (animazioni dello sfondo in pausa durante la rivelazione).

## Release 0.3.21 — 28 novembre 2026 (notte)

versionCode 24, `0.3.21`, **solo il numero di versione** (nessuna modifica nativa); il sito era già pubblicato (`5207b30`). APK firmato `nummo-0.3.21.apk` (SHA-256 `2ad0864a…25e225`, certificato `00b1c85c…0fcf` = quello della 0.3.20, verificato con `apksigner`), release GitHub `android-v0.3.21`. Chi ha la 0.3.20 vede la schermata di aggiornamento (non obbligatoria) alla prossima apertura. Non provata sul telefono.

## Barra in alto sempre piena nel browser; sfondo predefinito «Particelle» — 28 novembre 2026 (sera)

Su richiesta (screenshot della PWA): la barra trasparente in cima (commit `4e32fb0`) è **annullata**; nel browser e nella PWA la barra in alto è di nuovo sempre piena (`colors.background`), nell'app Android resta il vetro sfocato. Poiché la barra piena taglia i cerchi con una linea netta, il predefinito di «Animazione dello sfondo» è ora **Particelle** (`defaultBackground` in `theme/background.ts`, usato da `defaultPreferences` e dal ripiego di `parseBackground`; una scelta già salvata resta). I cerchi restano selezionabili. `npm run check` OK (632/632). Modifiche committate in `5d4088f` e ordine finale dello sfondo ripristinato in `e7af81d`. Entrambe le modifiche sono incluse nel deploy Hosting documentato per `03f724a`. Resa a schermo da verificare.

## «Altra ora» in due sezioni; «Particelle» prima nella lista — 28 novembre 2026 (sera)

Su richiesta (screenshot): «Altra ora» non è più una scheda con l'interruttore dentro `OptionRow`, ma un `ListGroup` a sé (icona matita) con due schede, `ToggleRow` e `RowBody` con il campo «Ora». Il supporto `toggle` di `OptionRow` e i suoi stili (evidenziazione a filo, spazio sotto) sono rimossi: le due sezioni «Altra ora» precedenti non valgono più. «Animazione dello sfondo»: prima «Particelle», poi (stessa sera, su richiesta) poi **«Anelli» prima voce e predefinita**, infine di nuovo **«Particelle» prima voce e predefinita** (`backgrounds` e `defaultBackground` in `theme/background.ts`; ordine: Particelle, Anelli, Cerchi, Spazio, Neve, Nessuna; una scelta salvata resta). `npm run check` OK (632/632).

## Tastiera e transizioni degli schermi — verifica locale del 28 novembre

Dopo i due filmati Android, il canvas dello sfondo conserva le posizioni durante il resize e ridimensiona il bitmap dopo 100 ms di stabilità. Gli schermi interi su smartphone seguono la tastiera via CSS senza aggiornare lo stato del riquadro a ogni resize. La copia animata in chiusura conserva il bitmap dello sfondo. Check superato (632 test e build demo). In Chromium a 390×844 verificati Importo, Nuova lista e il percorso Uscite → Modifica spesa → Categoria. Nel test dell’editor con tastiera simulata in sei passi la radice ha seguito il viewport e i campi sono rimasti visibili. Rilevati sei task da 51–54 ms. Fluidità da verificare nella WebView su telefono.

## Audit prestazioni — verifiche locali

Sul Web, il canvas di AppShell si sospende quando uno schermo opaco compatto senza posizioni intermedie ha finito di entrare e riprende all’uscita. I canvas interrompono le richieste di fotogrammi quando la pagina è nascosta o durante il cambio tema. Gli interruttori spostano il cursore via CSS, con verifica di movimento ridotto. La ricerca in Uscite riusa i nomi dei mesi per lingua.

Chromium headless, modalità Standard, 390×844 e CPU rallentata 4×, tre prove prima e tre dopo. A «Nuova lista» aperta, i ridisegni in una finestra di un secondo passano da 104–116 su due canvas a 61 su uno. Il p95 degli intervalli fra callback di animazione passa da 33,3–33,4 a 16,7–16,8 ms in quello scenario. Con tastiera simulata in sei passi la radice segue il viewport nei campioni finali. I task lunghi durante la prova restano variabili. `npm run check` (632/632) e `assembleDebug` offline riusciti. Nessun dispositivo collegato: tastiera WebView, fluidità a 90/120 Hz, RAM nativa e batteria restano da misurare.

In tre campioni separati da due secondi con «Nuova lista» aperta, la mediana di `TaskDuration` CDP scende da 1.990 a 1.506 ms. L’heap JS dopo GC resta circa 10,6 MiB. Il tempo dall’avvio alla disponibilità del modulo varia da 2,5 a 4,3 s prima e da 2,5 a 4,0 s dopo, con ampia sovrapposizione.


## Nuova spesa — schede dell’abbonamento

«Abbonamento» con la frequenza, «Prova gratuita» e «Prezzo promozionale» sono tre schede separate. Le ultime due compaiono quando Abbonamento è attivo. Verificati in Chromium a 390×844 e 1280×900 la separazione, i campi interni e la chiusura quando si spegne Abbonamento.
