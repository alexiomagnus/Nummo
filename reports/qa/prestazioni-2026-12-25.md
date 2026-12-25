# Prestazioni e fluidità, 25 dicembre 2026

Base `9cd093c`. Modifiche in locale, non pubblicate. **Nessuna prova sul Pixel 8 fisico**: non era collegato.

## Problemi e soluzioni

| # | Problema misurato | Causa | Gravità / rischio | Soluzione |
| --- | --- | --- | --- | --- |
| 1 | Pagina quasi invisibile per circa 200 ms a ogni cambio, il 46% del tempo con tocchi rapidi | Ingresso da opacità 0 in 300 ms, con la vecchia pagina già tolta | Alta / basso | Da 50% a 100% in 150 ms. Il movimento a molla è invariato |
| 2 | La navigazione reagiva solo a pagina pronta | Destinazione e pagina cambiavano nello stesso render | Alta / medio | `useMarked` (`useOptimistic`) nella sola navigazione |
| 3 | Un render React a ogni fotogramma di indicatore e pulsante, che rimandava la nuova pagina | `Animated.View` sul web e misura della pillola con `onLayout` | Alta / medio | `useFrameStyle` scrive gli stili sul nodo, geometria in percentuale |
| 4 | Prima visita di una pagina fino a circa 1 s in Chromium con CPU 4× | Pagina creata al tocco | Media / basso | `usePreparedPages`: una alla volta, nascoste, a browser libero |

File: `AppShell.tsx`, `navIndicator.ts`, `Workspace.tsx`, `tests/navIndicator.test.ts`, `scripts/measure-navigation.mjs` (nuovo).

## Misure

WebView 124, Pixel virtuale Android 15 con **rendering software**, 1.012 spese sintetiche (210 nel mese), tocchi `adb`. Mediane di due prove per versione, 15 cambi ciascuna dopo il primo giro.

| | Prima | Dopo |
| --- | --- | --- |
| Tocco → destinazione segnata | 184 / 176 ms | 101 / 95 ms |
| Massimo | 255 / 305 ms | 157 / 160 ms |
| Tocco → la nuova pagina compare | 184 / 176 ms | 140 / 136 ms |
| Tocco → oltre il 50% di opacità | 395 / 356 ms | 141 / 142 ms |
| Lo stesso, prima visita | 628 / 438 ms | 185 / 322 ms |
| `gfxinfo` p50 / p99 | 65 / 150 ms | 57 / 113-125 ms |
| Fotogrammi lenti (`gfxinfo`) | 78 / 79% | 68 / 68% |

I tempi per fotogramma dipendono dal rendering software: vale il confronto, non il valore. Non dicono se il telefono regge 60, 90 o 120 Hz.

Chromium, CPU 4×, stesso archivio: destinazione segnata in 109-227 ms prima e 62-72 ms dopo. Con tocchi rapidi il tempo sotto il 50% passa da 1.656 su 3.317 ms a 0. **Costo**: qui la nuova pagina compare più tardi (178-314 ms contro 109-227), perché React la disegna a fette tra i fotogrammi dell'indicatore. Resta leggibile prima. Nella WebView il costo non si è visto.

- Memoria dopo 96 cambi: 15,4 MB, nodi e listener stabili (prima 15,5 MB).
- Avvio con 5.000 spese: nessun nuovo task oltre 50 ms durante la preparazione delle pagine.
- Scorrimento di Uscite e Analisi: p95 18-19 ms prima e dopo, nessun intervento.
- Apertura del dettaglio e dei Filtri: un fotogramma lungo di 150-200 ms con CPU 4×. Una sola prova, nessun intervento.

## Provato e scartato

Escludere le icone dall'attesa delle immagini di React (`onLoad`): nessuna differenza in tre confronti alternati. Le misure nella WebView e le suite emulatore, hybrid, tastiera e navigazione sono state fatte con questa modifica ancora presente. Typecheck, unit e build sono stati ripetuti dopo averla tolta.

## Verifiche

- Typecheck, 729 test (uno nuovo sulla geometria), build demo, emulatore 40/40, hybrid 11/11, audit del dominio con l'eccezione R3 già accettata.
- `check-navigation` in Avanzata: chiaro a 412 px, scuro con movimento ridotto a 360 px. `check-keyboard` (WebView simulata) e `check-ime-transitions` senza errori.
- A 360, 412, 800 e 1280 px: tocchi, tocchi rapidi, Indietro, invio da tastiera, rotazione. Trascinamento anche annullato a 360 e 412 px. Una spesa salvata compare in Uscite mai aperta e in Analisi.
- Non provati: telefono, 90 e 120 Hz, batteria, ritorno dal secondo piano, passaggio offline/online, interfaccia inglese (testi invariati).

## Limiti e prossimi passi

1. Ripetere la misura sul Pixel 8 prima di pubblicare: il 23 dicembre un'altra modifica all'indicatore era migliore al computer e peggiore sul telefono.
2. Le etichette dei campi Paper ripetono l'animazione quando la pagina torna visibile: un render per fotogramma per circa 150 ms su Uscite. Correggerlo richiede di intervenire su Paper.
3. Il pulsante Nuova spesa cambia larghezza, quindi il layout si ricalcola a ogni fotogramma. Serve ad allargare la pillola.
4. Profilare l'apertura del dettaglio, se il ritardo si nota sul telefono.
5. Nel codice Kotlin letto (`MainActivity`, manifest, Gradle) non è emersa una causa di lentezza. Le altre classi non sono state analizzate.
