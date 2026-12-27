# Test end-to-end di Nummo su Android

27 dicembre 2026, Pixel 8 collegato con ADB. Solo test e diagnosi: nessuna modifica al codice.

## Riepilogo

L'app è stabile e i calcoli sono corretti. Nessun crash, ANR o errore JavaScript, nessuna perdita di dati. Tutti i totali ricalcolati a parte coincidono.

I problemi confermati sono 10: **0 Critical, 0 High, 4 Medium, 6 Low**.

| ID | Gravità | Problema | Riproduzione |
| --- | --- | --- | --- |
| [M1](#m1) | Medium | Il tocco su un promemoria non apre la pagina promessa, se Android ha chiuso l'app | 3 su 3 |
| [M2](#m2) | Medium | `1.234` digitato in euro viene salvato come 1,23 € | 1 salvataggio, comportamento deterministico |
| [M3](#m3) | Medium | Chiusura brusca subito dopo "Salva spesa": la bozza torna e si può creare un doppione | 5 su 5 entro 0,8 s |
| [M4](#m4) | Medium | Lo sfondo predefinito usa circa l'85% di un core anche a riposo | 8 campioni su 8 |
| [B1](#b1) | Low | Con carattere di sistema al 150% il totale di Analisi è troncato | 1 prova |
| [B2](#b2) | Low | "Cambio di riferimento" con la data di domani | 1 prova, confermata dalla fonte |
| [B3](#b3) | Low | Spazio vuoto sopra la maniglia dei pannelli a metà altezza | 2 pannelli |
| [B4](#b4) | Low | "Vicino al limite" mostrato in verde con una spunta | sempre |
| [B5](#b5) | Low | Un'impostazione cambiata subito prima di una chiusura brusca si perde | 2 su 2 entro 0,7 s |
| [B6](#b6) | Low | Il pulsante "Annulla" di un abbonamento è ambiguo | sempre |

**Aggiornamento, stesso giorno:** M1, M2, M3, B1, B2, B3, B4 e B6 corretti nel codice e provati su un emulatore Android, non ancora sul telefono. M4 corretto accendendo la pausa di serie: vale per chi non ha ancora preferenze salvate. B5 accettato così: una seconda copia delle preferenze costerebbe più del difetto. Il resto del documento descrive lo stato prima delle correzioni.

**Ordine consigliato:** M1, M2, M3 (risolve in parte anche B5), M4, poi B1 e i restanti.

Dell'[audit del 24 dicembre](../audit-android-2026-12-24.md) risultano risolti sul telefono: A1 (salvataggio annullato), A2 (CSV reimportabile), M1 (avvio offline), M4 (modifiche e bozze perse), B6 (tastiera in orizzontale) e B7 (carattere applicato ad app aperta).

## Ambiente

| Voce | Valore |
| --- | --- |
| Telefono | Pixel 8, Android 17 (API 37), build CP4A.261205.008.B2, 1080×2400, 420 dpi, 120 Hz, navigazione a gesti |
| WebView | 159.0.8154.107 |
| App personale | `app.nummo.android` 1.0.21 (60) |
| App provata | `app.nummo.android.debug` 1.0.21 (60), compilata da `fd717d7` |
| Bundle web | build demo da `fd717d7`, servita dal PC con `adb reverse` |
| Dati | sintetici: archivio vuoto, 109 spese, 7.642 spese |

- **Dati personali.** L'app personale è stata solo avviata: nessun tocco, nessuno screenshot, nessuna chiusura forzata. Tutte le scritture sono avvenute nell'app di debug, che ha un archivio separato.
- **Differenza dalla produzione.** Hosting pubblica `84da3ab`. Il bundle provato comprende in più `fd717d7` (rimozione di codice inutilizzato).
- **Metodo.** Tocchi, testo, tasti e gesti via ADB. Il debug remoto della WebView è servito a trovare gli elementi e a leggere IndexedDB.

## Problemi

<a id="m1"></a>
### M1. Il promemoria non apre la pagina promessa (Medium)

**Passi**
1. Attivare le notifiche e mandare Nummo in secondo piano.
2. Lasciare che Android termini il processo (nel test: `am kill`).
3. Toccare "Rinnovo in arrivo… Tocca per vedere i rinnovi."

**Atteso:** si apre Uscite → Abbonamenti.
**Effettivo:** si apre Nuova spesa e la destinazione va persa.

| Stato dell'app | Rinnovo | Budget |
| --- | --- | --- |
| Chiusa del tutto | Abbonamenti ✓ | Fondi ✓ |
| Terminata da Android in secondo piano | **Nuova spesa ✗** | **Nuova spesa ✗** |
| In secondo piano | Abbonamenti ✓ | Fondi ✓ |

La prima osservazione viene da una notifica reale, le sei della tabella dallo stesso Intent inviato con `am start`. Il caso che fallisce è frequente, perché un promemoria arriva di solito ore dopo l'ultimo uso.

**Causa:** con uno stato salvato, `MainActivity.kt:330` ripristina la WebView e non usa `startUrl(intent)`. La destinazione passa allora solo da `onNewIntent` (righe 574-580), che chiama `window.nummoNotificationOpened` quando la pagina non l'ha ancora definita. La chiamata viene ignorata in silenzio.

**Soluzione:** conservare la destinazione in Kotlin finché la pagina non la ritira tramite il ponte all'avvio. In alternativa, caricare `startUrl(intent)` quando l'Intent contiene `notifica`, anche con uno stato salvato. Serve un nuovo APK.

<a id="m2"></a>
### M2. `1.234` diventa 1,23 € (Medium)

**Passi:** in Nuova spesa digitare `1.234`, completare i campi e salvare.

**Atteso:** 1.234,00 €, oppure un errore.
**Effettivo:** l'ultima cifra viene scartata e si salvano 123 centesimi, senza avvisi. L'importo resta visibile come "1.23 €" prima del salvataggio. Con `1.234,56` il campo mostra `1.23,` e il salvataggio viene rifiutato.

**Evidenza:** [campo dopo la digitazione](evidenze/M2-importo-1234-diventa-1-23.png).

**Causa:** il punto vale sempre come separatore decimale. `amountInputFits` (`src/domain/expense.ts:94`) ferma il campo a due decimali e la cifra in più viene ignorata. L'app stessa scrive però gli importi con il punto delle migliaia ("13.002,35 €"), quindi l'utente è invitato a usarlo.

**Soluzione:** quando arriva una terza cifra dopo un punto, interpretarlo come separatore delle migliaia nelle lingue che lo usano così, oppure mostrare un errore. Aggiungere test per `1.234`, `1.234,56` e `1,234.56`.

**Nota:** con lo yen `1.000` diventa correttamente 1000. Lo stesso filtro trasforma però `3,33` in 333 ¥.

<a id="m3"></a>
### M3. Bozza recuperata per una spesa già salvata (Medium)

**Passi**
1. Compilare Nuova spesa e attendere qualche secondo.
2. Toccare "Salva spesa" e terminare subito il processo.
3. Riaprire l'app.

**Atteso:** modulo vuoto.
**Effettivo:** la spesa è nell'archivio, ma il modulo torna compilato con "Bozza recuperata. **Non è ancora salvata**". Toccando di nuovo Salva si ottengono due spese uguali (verificato).

| Chiusura dopo il salvataggio | Bozza ricomparsa |
| --- | --- |
| 250, 300 e 600 ms, app in primo piano | sì, 4 su 4 |
| Home dopo 300 ms, chiusura dopo altri 500 ms | sì, 1 su 1 |
| 1.500 e 3.000 ms | no, 0 su 2 |
| App trascinata via dai Recenti dopo circa 1,2 s | no, 0 su 3 |

La probabilità è bassa: serve un crash, un riavvio o una chiusura forzata in quel momento. La gravità resta media perché il messaggio è falso e porta a un doppione.

**Evidenza:** [bozza dopo il salvataggio](evidenze/M3-bozza-dopo-salvataggio.png).

**Causa probabile:** `ExpenseForm.tsx:270` toglie la bozza da `localStorage` prima dell'invio, ma Chromium scrive `localStorage` su disco in ritardo. La transazione IndexedDB arriva prima. Il commento in `src/services/expenseDraft.ts` descrive proprio il doppione che si voleva evitare.

**Soluzione:** salvare nella bozza l'UUID della futura spesa e usarlo all'invio. Alla riapertura, scartare la bozza se quell'ID esiste già. Così anche un secondo salvataggio non crea doppioni.

<a id="m4"></a>
### M4. Consumo dello sfondo a riposo (Medium)

**Passi:** aprire Nuova spesa con le impostazioni predefinite e non toccare nulla.

| Situazione | App | Renderer | Fotogrammi al secondo |
| --- | --- | --- | --- |
| Predefinita, per 43 s | 46-55% | 33-36% | circa 26 |
| "Pausa dello sfondo animato" accesa, dopo 15 s | 0,6% | 0,5% | 0 |
| In secondo piano | 0,2% | 0% | 0 |

100% = un core. Il 24 dicembre erano circa 115% e 62%, quindi il limite di fotogrammi ha aiutato. L'effetto sulla batteria non è stato misurato, perché il telefono era in carica.

**Causa:** `backgroundIdleStop: false` in `src/features/settings/preferences.ts:63`. È una scelta esplicita del 25 dicembre, non un errore.

**Soluzione:** valutare di accendere la pausa di serie per i nuovi utenti. Funziona già bene.

<a id="b1"></a>
### B1. Testi troncati con carattere al 150% (Low)

In Analisi il totale diventa "386.797…", quindi il dato principale non si legge. In Nuova spesa "Template" e il nome del viaggio sono tagliati. In Fondi l'avviso sulle spese senza fondo si riduce a una colonna stretta. Evidenze: [Analisi](evidenze/B1-carattere-150-totale.png), [Fondi](evidenze/B1-carattere-150-fondi.png).

**Causa probabile:** la dimensione del totale (`src/features/dashboard/charts.tsx:127-131`) non tiene conto dell'ingrandimento applicato dalla WebView con `textZoom`.
**Soluzione:** misurare il testo reale e ridurlo finché entra. In Fondi, mandare il pulsante sotto il testo.

<a id="b2"></a>
### B2. Cambio con la data di domani (Low)

Creando un viaggio in Giappone il 27 dicembre compare "Cambio di riferimento del 28 dicembre". [Evidenza](evidenze/B2-cambio-data-futura.png).

**Causa:** Frankfurter v2 restituisce `"date":"2026-12-28"` (verificato con JPY, USD e GBP). `RateField.tsx:67` la mostra così com'è. La conversione è corretta.
**Soluzione:** mostrare al massimo la data di oggi.

<a id="b3"></a>
### B3. Spazio vuoto sopra la maniglia (Low)

Nei pannelli aperti a metà (calendario, ora delle notifiche) restano circa 65 dp vuoti tra il bordo e la maniglia. Lo spazio rimane anche a pannello fermo. [Evidenza](evidenze/B3-spazio-sopra-maniglia.png).

**Causa:** `src/components/ScreenLayer.tsx:502-505` aggiunge `insets.top` anche quando il pannello non arriva alla barra di stato.
**Soluzione:** applicarlo solo a tutta altezza.

<a id="b4"></a>
### B4. "Vicino al limite" sembra positivo (Low)

Un fondo al 95% del budget mostra la barra verde chiaro e l'icona di spunta. [Evidenza](evidenze/B4-vicino-al-limite-verde.png).

**Causa:** `src/features/funds/BudgetMeter.tsx:18` usa `colors.tertiary` e la riga dello stato usa `checkCircle`.
**Soluzione:** un colore ambra e un'icona di avviso.

<a id="b5"></a>
### B5. Impostazione persa con una chiusura brusca (Low)

Un interruttore cambiato e seguito da una chiusura forzata entro circa 0,7 s torna al valore precedente. Dopo 2,5 s, o passando dalla Home, si conserva. La causa è la stessa di M3, il ritardo di `localStorage`. L'effetto è trascurabile: nessun intervento urgente.

<a id="b6"></a>
### B6. "Annulla" ambiguo (Low)

Nel dettaglio di un abbonamento, "✕ Annulla" sotto "Modifica" sembra chiudere la schermata, ma avvia l'annullamento dell'abbonamento. Un secondo passaggio protegge dagli errori. **Soluzione:** scrivere "Annulla abbonamento", come già fa l'etichetta accessibile.

## Da approfondire

- **Fotogrammi con la tastiera.** `gfxinfo` segna 5,6%, 6,1% e 7,4% di jank in tre serie, contro lo 0,7-1% documentato per la 1.0.0. I tempi sono però simili (p95 17 ms, p99 21 ms) e nel video non si vedono scatti. Può dipendere dai fotogrammi totali, ora molto meno numerosi. Non è una regressione accertata.
- **Grafico a barre.** Le barre sono in scala con la categoria maggiore: una al 54% appare quasi piena. È voluto nel codice (`BarChart.tsx:43`), ma accanto alla percentuale può confondere.

## Copertura

| Area | Esito | Verificato |
| --- | --- | --- |
| Primo avvio | Superato | Scelta della modalità, valuta, tour, permesso notifiche negato |
| Spese | **M2, M3** | Creazione, modifica, eliminazione, campi vuoti, zero, importo massimo, 100 caratteri, 3 tocchi rapidi = 1 spesa, conferma di scarto |
| Abbonamenti | Superato, B6 | Frequenza obbligatoria, creazione, annullamento, riattivazione, totale dei rinnovi |
| Categorie | Superato | Creazione, nome duplicato rifiutato, eliminazione, protezione se in uso |
| Fondi e budget | Superato, B4 | Creazione, saldo, trasferimento, entrata, budget superato |
| Liste | Superato | Prodotti, prezzi, spunta, eliminazione, registrazione come spesa |
| Template, viaggi, condivise | Superato, B2 | Uso di un template, spesa in yen, divisione di 10 € in tre, rimborso |
| Uscite e Analisi | Superato | Ricerca, filtro per fondo, mesi, anno, tre grafici, transazioni di una categoria |
| Impostazioni | Superato, B5 | Lingua, tema, disattivazione di Fondi, conservazione dopo il riavvio |
| Inglese | Superato | 13 pagine senza testi italiani rimasti |
| Backup e CSV | Superato | File corrotto rifiutato, unione, sostituzione, annullamento segnalato, reimportazione senza doppioni |
| Notifiche | **M1** | Budget ricevuta subito, rinnovo consegnato alle 20:00:00 con il processo terminato |
| Interfaccia | Superato, B1, B3 | Tema chiaro e scuro, tastiera, pannelli, gesto Indietro, orizzontale |
| Offline | Superato | Avvio a freddo, salvataggio e navigazione senza server |
| Cancellazioni | Superato | Elimina tutte le spese, Ripristina Nummo (solo app di prova) |

Sul PC: typecheck pulito, 839 test unitari su 839, suite con emulatori Firebase senza errori.

### Integrità dei dati

- **Totali.** Dicembre 779,46 €, novembre 681,98 €, anno 2.948,60 € (senza la spesa limite), rinnovi 98,95 €, saldo del fondo 15,04 €: tutti uguali al ricalcolo.
- **Backup.** 124 spese su 124 identiche all'archivio. Reimportando JSON e CSV non c'è nulla da aggiungere.
- **Interruzioni.** Quattro chiusure tra 60 e 810 ms durante una sostituzione che dura 2,3 s: archivio sempre integro, mai parziale.

## Prestazioni

| Misura | 124 spese | 7.642 spese |
| --- | --- | --- |
| Avvio a freddo (mediana di 5) | 734 ms | 648 ms |
| Primo contenuto della pagina (mediana di 5) | 704 ms | 456 ms |
| Rientro nell'app | 24-40 ms | 23-45 ms |
| 12 cambi pagina | jank 0,39%, p99 13 ms | jank 0,65%, p99 15 ms |
| Scorrimento di Uscite | jank 2,24%, p99 19 ms | jank 2,49%, p99 22 ms |
| Memoria dell'app (PSS) | 351 MB | 319 MB |
| Ricerca, blocchi oltre 48 ms | non misurato | nessuno |

- **Archivio grande:** nessun rallentamento. L'unione di 7.515 spese richiede 1,9 s, con un blocco massimo di 332 ms.
- **Memoria:** dopo 144 cambi pagina nodi (2.393) e listener (689) sono identici e l'heap passa da 21,4 a 22 MB. Nessun segno di memory leak.
- **Transizioni:** 1.134 fotogrammi analizzati tra tastiera, pannelli, menu e tema. Nessuno sfarfallio, nessuna banda nera, nessuna pausa oltre 50 ms. [Estratto](evidenze/OK-transizioni-fotogrammi.jpg).
- **App personale:** un solo avvio a freddo in 1.561 ms, con sito e dati reali, quindi non confrontabile con la tabella.

Evidenze positive: [avvio offline](evidenze/OK-avvio-offline.png), [tastiera in orizzontale](evidenze/OK-orizzontale-tastiera.png).

## Limiti

**Bloccati**
- Avanzata sul telefono: accesso Google e sincronizzazione reale toccano dati veri. I conflitti sono coperti solo dalla suite con emulatori.
- AI, scansione, fotocamera e dettatura: richiedono una chiave personale. I permessi di fotocamera e microfono negati non sono quindi verificati.
- Blocco con impronta: serve la persona proprietaria del telefono.
- `npm run test:hybrid`: non eseguito, perché l'emulatore Firestore personale era già attivo sulla porta 8180 ed è stato lasciato intatto.

**Non eseguiti**
- Modalità aereo reale: è stato reso irraggiungibile il server, senza spegnere le radio.
- TalkBack, navigazione a tre pulsanti, altri telefoni, aggiornamento dell'APK dall'app, uso prolungato.
- Tracce Perfetto: sono bastati `gfxinfo`, `/proc`, `meminfo` e l'analisi dei video.
- Prova gratuita, prezzo promozionale, ricarica mensile, archiviazione di un fondo, "Cambia valuta".

## Stato finale del telefono

App di debug disinstallata e file di prova eliminati. Carattere e rotazione sono ai valori iniziali. L'app personale ha la stessa versione e la stessa data di aggiornamento di prima.
