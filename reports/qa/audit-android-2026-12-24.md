# Audit QA di Nummo su Android

Data: 24 dicembre 2026. Prove eseguite sull'APK installato su un telefono reale, collegato con ADB.

> **Stato al 25 dicembre 2026.** Il testo sotto resta quello dell'audit. Corretti dopo: A1-A4 (`92633dd`, sito e APK 1.0.16), M2 e M3 (`1fe43fd`),
> M4 (`31b2286`) e M1 (`0c9c5a4`), tutti pubblicati. A1-A4, B4, B6 e B7 provati dal proprietario sul telefono il 25 dicembre. B1-B3 corretti e pubblicati
> il 25 dicembre (`cc5be9e`). B5 corretto e pubblicato il 25 dicembre (`2004236`). B4 e B6 corretti e pubblicati il 25 dicembre (`35d9707`). B7 corretto il 25 dicembre (`7348c5d`, sito e APK 1.0.17). S1 e S2 confermati, corretti e pubblicati il 25 dicembre (`edbec66`); S3 resta una scelta di chi pubblica, ora segnalata da `build:cloud`.

## Sintesi

Nessun problema critico: nessun crash, nessun ANR, nessuna spesa persa o duplicata nella configurazione di produzione. I problemi confermati sono 15: **4 di gravità alta, 4 media, 7 bassa**. Tre altri punti sono soltanto sospetti.

| ID | Gravità | Problema |
| --- | --- | --- |
| [A1](#a1) | Alta | Annullando il salvataggio, Nummo dichiara comunque "Backup scaricato" |
| [A2](#a2) | Alta | Il CSV esportato da Nummo non si può reimportare nell'app Android |
| [A3](#a3) | Alta | Digitando in fretta un importo si perdono i decimali (`12,5` diventa `12,00`) |
| [A4](#a4) | Alta | Lo sfondo predefinito "Particelle" occupa oltre 2 core a riposo |
| [M1](#m1) | Media | L'app non si avvia offline, nemmeno in Standard (limite già documentato) |
| [M2](#m2) | Media | Il riepilogo di ripristino resta vecchio dopo un cambio dei dati |
| [M3](#m3) | Media | I contenuti coperti da una schermata restano esposti all'accessibilità |
| [M4](#m4) | Media | Modifiche e bozze perse senza avviso |
| [B1](#b1) | Bassa | Spese dello stesso giorno in ordine casuale |
| [B2](#b2) | Bassa | Campi importo senza nome accessibile in Nuovo fondo |
| [B3](#b3) | Bassa | "Abbonamenti" viene annunciato "Pagamenti ricorrenti" |
| [B4](#b4) | Bassa | La ricerca blocca la pagina con archivi grandi |
| [B5](#b5) | Bassa | Testi troncati con schermo stretto o carattere grande |
| [B6](#b6) | Bassa | In orizzontale la tastiera copre quasi tutto il modulo |
| [B7](#b7) | Bassa | La dimensione carattere di sistema si applica solo al riavvio |

Ordine consigliato: A1, A3, A2, A4. A1 viene prima perché può precedere una cancellazione irreversibile.

## Ambiente

| Voce | Valore |
| --- | --- |
| Telefono | Pixel 8, Android 17 (API 37), patch 5 dicembre 2026, 1080×2400, 420 dpi, 120 Hz |
| WebView | 159.0.8154.107 |
| APK provato | debug `app.nummo.android.debug` 1.0.15 (54) |
| Bundle web | commit `745e074`, build demo servita dal PC con `adb reverse` |
| Dati | solo sintetici: archivi da 109, 7.515 e 30.000 spese |
| Avanzata | emulatori Firebase isolati, progetto `demo-nummo` |

- **App personale non toccata.** L'APK release installato era già identico (SHA-256) all'ultimo disponibile, quindi non andava aggiornato. Contiene dati reali: non è stato aperto. Le prove usano l'APK debug, un pacchetto separato con dati propri.
- **Commit successivi.** Durante l'audit `main` è avanzato a `8a8e20d`. Quelle modifiche non sono state provate. Il codice indicato come causa di A1, A2, A3 e B1 è ancora presente.
- **Misure.** L'APK debug con server locale non include la latenza di rete del sito pubblicato.

## Problemi confermati

### Gravità alta

<a id="a1"></a>
#### A1. Annullando il salvataggio, Nummo dichiara comunque "Backup scaricato"

**Passi**
1. Menu → Archiviazione e backup → Elimina tutte le spese.
2. Nel dialogo premere "Scarica backup (JSON)".
3. Nella finestra di Android premere Indietro, senza salvare.

**Atteso**: il dialogo segnala che il backup non è stato salvato e permette di riprovare.

**Effettivo**: il pulsante diventa "✓ Backup scaricato" e si disattiva, accanto a "Elimina tutte". Nessun file è stato creato (6 elementi nella cartella prima e dopo). Lo stesso accade con "Scarica backup" nella pagina: "Ultimo backup" passa da 18:30 a 18:49, e questo rinvia anche il promemoria.

**Evidenza**: [dialogo dopo l'annullamento](evidenze/A1-falso-backup-scaricato.png).

**Causa**: `downloadBackup` (`src/features/backup/BackupActions.tsx:89`) restituisce l'ora subito dopo `bridge.saveFile`, che non comunica alcun esito. In `MainActivity.kt:705` l'annullamento non viene notificato alla pagina. Dal codice, anche un errore di scrittura mostra solo un avviso nativo mentre la pagina segna il backup come riuscito (caso non provato).

**Soluzione**: dare a `saveFile` un identificativo e restituire `ok`, `cancelled` o `error` con `nummoAndroidResult`, come già avviene per l'autenticazione. Aggiornare "Ultimo backup" solo con `ok`. La sostituzione in Avanzata ha già una verifica del file salvato.

<a id="a2"></a>
#### A2. Il CSV esportato da Nummo non si può reimportare nell'app Android

**Passi**
1. Esportare le transazioni in CSV e salvare il file in Download.
2. Avviare l'importazione da CSV e aprire quella cartella.

**Atteso**: il file è selezionabile.

**Effettivo**: il file è grigio e il tocco non ha effetto.

**Evidenza**: [selettore con il CSV disattivato](evidenze/A2-csv-disattivato.png). MediaStore classifica il file come `text/comma-separated-values`.

**Causa**: `accept='.csv,text/csv'` (`BackupActions.tsx:186`) e `params.createIntent()` (`MainActivity.kt:519`) chiedono solo `text/csv`, che non coincide con il tipo assegnato da Android.

**Soluzione**: impostare in Kotlin `EXTRA_MIME_TYPES` con `text/csv`, `text/comma-separated-values` e `text/plain`, lasciando la validazione al parser. In alternativa, ampliare `accept`.

<a id="a3"></a>
#### A3. Digitando in fretta un importo si perdono i decimali

**Passi**: in Nuova spesa digitare rapidamente `12,5` e salvare.

**Atteso**: 12,50 €.

**Effettivo**: 12,00 €, senza alcun errore. Nel database risultano 1200 centesimi.

**Frequenza** (importi errati su 8 tentativi, per intervallo nominale tra i tasti):

| CPU | 20 ms | 40 ms | 60 ms | 90 ms | 130 ms |
| --- | --- | --- | --- | --- | --- |
| Normale | 1 | 0 | 0 | 0 | 0 |
| Rallentata 4× | 3 | 0 | 0 | 0 | 0 |
| Rallentata 6× | 5 | 6 | 5 | 1 | 0 |

Sul Pixel 8 a velocità normale serve una digitazione più rapida di quella umana (circa 23–35 ms reali). Con CPU rallentata 6×, che simula un telefono lento o occupato, l'errore compare a circa 72–160 ms, cioè a velocità umana. La gravità è alta perché l'importo sbagliato viene salvato in silenzio.

**Evidenza**: [gli zeri automatici selezionati](evidenze/A3-zeri-automatici.png).

**Causa**: `src/components/AmountInput.tsx:9-14` aggiunge "00" dopo la virgola, ma li seleziona solo al fotogramma successivo. Una cifra che arriva prima finisce dopo gli zeri (`12,005`) e viene scartata.

**Soluzione**: impostare la selezione in modo sincrono (layout effect), oppure trattare una cifra digitata subito dopo gli zeri automatici come loro sostituzione. Aggiungere un test con `12,` → `12,005` → `12,50`.

<a id="a4"></a>
#### A4. Lo sfondo predefinito "Particelle" occupa oltre 2 core a riposo

**Passi**: aprire Nuova spesa, non toccare nulla e misurare con `top` per 6 secondi.

**Atteso**: consumo vicino a zero.

**Effettivo** (100% = un core):

| Sfondo | App | Renderer | SurfaceFlinger | Fotogrammi in 6 s |
| --- | --- | --- | --- | --- |
| Particelle | 115% | 62% | 44% | 786 |
| Nessuno | 0,8% | 0,3% | 0,1% | 0 |
| Particelle (ripetizione) | 121% | 74% | 45% | 784 |

In background scende a circa l'1%. L'effetto sulla batteria non è stato misurato: il telefono era alimentato via USB.

**Causa**: l'animazione ridisegna a ogni fotogramma, a 120 Hz, senza limite. La documentazione cita già un costo continuo di batteria.

**Soluzione**: limitare a 30 fps, fermare l'animazione dopo alcuni secondi senza tocchi, oppure usare uno sfondo statico come predefinito.

### Gravità media

<a id="m1"></a>
#### M1. L'app non si avvia offline, nemmeno in Standard

**Passi**: chiudere l'app, rendere irraggiungibile il sito, riaprire.

**Atteso**: in Standard i dati sono sul telefono, quindi dovrebbero essere consultabili.

**Effettivo**: "Sei offline" con "Riprova". Ad app già aperta, salvataggio e navigazione funzionano anche senza server.

**Evidenza**: [avvio senza server](evidenze/M1-avvio-offline.png).

**Causa**: la WebView carica il sito pubblicato e non esiste una copia locale. È un limite noto e documentato.

**Soluzione**: service worker con cache dell'app, oppure bundle incluso nell'APK con `WebViewAssetLoader`. La seconda strada cambia l'origine e richiede una migrazione di IndexedDB.

<a id="m2"></a>
#### M2. Il riepilogo di ripristino resta vecchio dopo un cambio dei dati

**Passi**
1. Scegliere un backup già presente: "Niente da aggiungere: dati già presenti."
2. Senza chiudere il riepilogo, eliminare tutte le spese.

**Atteso**: il riepilogo si ricalcola o si chiude.

**Effettivo**: con 0 spese il messaggio resta e "Unisci" è disattivato. Scegliendo di nuovo il file il calcolo è corretto.

**Causa**: `preview` (`BackupActions.tsx`) viene calcolato solo alla scelta del file.

**Soluzione**: azzerare o ricalcolare il riepilogo quando cambiano i dati.

<a id="m3"></a>
#### M3. I contenuti coperti da una schermata restano esposti all'accessibilità

**Passi**: aprire Dettagli → Modifica spesa e leggere l'albero con UI Automator.

**Atteso**: compare solo la schermata in primo piano.

**Effettivo**: compaiono anche i controlli della pagina e del dettaglio sottostanti. L'effetto concreto con TalkBack non è stato provato.

**Causa**: gli overlay usano `aria-modal=true`, ma il contenuto sottostante non ha `inert` né `aria-hidden`.

**Soluzione**: applicare `inert` ai livelli coperti nel componente overlay condiviso.

<a id="m4"></a>
#### M4. Modifiche e bozze perse senza avviso

**Passi e risultato**
- Modifica spesa: cambiare un campo e premere Indietro. Le modifiche spariscono senza conferma.
- Nuova spesa: compilare, andare alla Home e lasciare che Android termini il processo. Alla riapertura la bozza non c'è.

**Atteso**: conferma prima di scartare, bozza recuperata.

**Nota**: la bozza resta con un normale passaggio alla Home e con il cambio di pagina.

**Causa**: lo stato dei moduli vive solo in memoria.

**Soluzione**: dialogo "Scartare le modifiche?" quando il modulo è cambiato, bozza in `sessionStorage` o nell'archivio locale.

### Gravità bassa

<a id="b1"></a>
**B1. Spese dello stesso giorno in ordine casuale.** Salvare più spese con la stessa data e aprire Uscite: l'ultima inserita non è per forza in cima. A parità di data `src/domain/history.ts:191` ordina per chiave, cioè un UUID. Soluzione: usare la data di creazione come secondo criterio. Anche le categorie predefinite appaiono in un ordine non riconoscibile.

<a id="b2"></a>
**B2. Campi importo senza nome accessibile.** In Fondi → Nuovo fondo, saldo iniziale e budget hanno `aria-label` nullo e nessuna etichetta associata. Anche il campo Nota di "Trasferisci tra fondi" risulta senza nome. Soluzione: aggiungere le etichette localizzate.

<a id="b3"></a>
**B3. Nome annunciato diverso da quello visibile.** In Uscite il selettore mostra "Abbonamenti" ma espone "Pagamenti ricorrenti". Chi usa i comandi vocali non trova il testo che legge. Soluzione: usare lo stesso testo.

<a id="b4"></a>
**B4. La ricerca blocca la pagina.** Digitando in "Cerca per nome" il blocco è di 178 ms con 7.515 spese e di 286 ms con 30.000. Con archivi normali non si nota. Soluzione: `useDeferredValue` o un breve ritardo, e testo normalizzato in cache.

<a id="b5"></a>
**B5. Testi troncati.** A 320 dp il mese diventa "Dicembre…" e in Analisi il simbolo € va a capo da solo. Con carattere di sistema al 150% il mese diventa "Dicembre 2…", quindi l'anno non si legge, e le etichette dei campi risultano tagliate. Evidenze: [320 dp](evidenze/B5-320dp-analisi.png), [150%](evidenze/B5-carattere-150.png). Soluzione: mese abbreviato quando manca spazio, spazio non separabile prima di €, altezza delle etichette proporzionale al carattere.

<a id="b6"></a>
**B6. Tastiera in orizzontale.** Il campo Importo resta visibile solo in parte sotto l'intestazione. [Evidenza](evidenze/B6-orizzontale-tastiera.png). Soluzione: ridurre o nascondere l'intestazione quando l'altezza è minima.

<a id="b7"></a>
**B7. Carattere di sistema applicato solo al riavvio.** Cambiando la dimensione ad app aperta non succede nulla; dopo il riavvio il testo passa da 16 a 24 px. Il manifest dichiara di gestire `fontScale` (`AndroidManifest.xml:38`), ma nel codice nativo non c'è nulla che aggiorni la WebView. Soluzione: aggiornare `settings.textZoom` in `onConfigurationChanged`.

## Problemi sospetti

- **S1. Pagina sotto la barra di stato.** Con la tastiera aperta, uno scorrimento programmato (`scrollIntoView`) sposta la pagina di 57 px e l'intestazione si sovrappone alla barra di stato ([evidenza](evidenze/S1-pagina-sotto-barra-di-stato.png)). Con input reale non si riproduce: provati il tasto → di Gboard, cinque Tab e il trascinamento. Potrebbe accadere con TalkBack. Verifica possibile: `overflow: clip` al posto di `hidden`.
- **S2. Listener in crescita.** Circa 2 in più a ogni cambio pagina e 1–3 a ogni dettaglio. In 15 cicli l'heap passa da 31 a 31,8 MB e i nodi DOM restano stabili. Origine non trovata, nessun effetto osservato.
- **S3. Cache Firestore solo in memoria.** Senza `EXPO_PUBLIC_FIRESTORE_CACHE=persistent`, una spesa di Avanzata ancora in coda si perde se Android termina l'app (riprodotto). Con la cache su disco si conserva e si sincronizza (verificato). La configurazione di produzione locale la attiva, quindi il rischio riguarda solo chi pubblica una propria copia senza quella variabile. L'app avvisa già di tenerla aperta.

## Verifiche superate

**Spese**: campi obbligatori, creazione, modifica, eliminazione con conferma. Tre tocchi rapidi su Salva creano una sola spesa.

**Interruzioni**: 12 chiusure forzate durante il salvataggio, 12 spese salvate una volta sola. Tre chiusure durante la sostituzione dell'archivio: sempre tutto o niente.

**Fondi e budget**: creazione, nomi duplicati rifiutati, trasferimento, "Vicino al limite" e "Budget superato di 3,72 €" corretti, notifica ricevuta.

**Abbonamenti**: frequenza obbligatoria, creazione, prossimo rinnovo, annullamento con storico.

**Categorie e liste**: creazione ed eliminazione, categoria in uso protetta, totale della lista e registrazione come spesa.

**Totali e filtri**: i totali di quattro mesi coincidono con il calcolo sui dati. Il filtro per fondo dà 279,06 €, come atteso. I tre grafici mostrano lo stesso totale.

**Backup**: esportazione JSON e CSV, JSON corrotto rifiutato, unione senza duplicati. Ripristino del proprio backup: nessuna differenza su 124 spese.

**Avanzata su emulatori**: salvataggio, coda offline, invio al ritorno del server, dati separati da Standard.

**Interfaccia**: gesto Indietro dal bordo, chiusura dei livelli uno alla volta, tema chiaro e scuro, barre di sistema, vibrazione, promemoria programmati. In 680 fotogrammi di apertura e chiusura della tastiera non ci sono bande nere né sfarfallii.

**Stabilità**: nessun crash nativo, ANR o errore JavaScript. Le sole chiusure registrate da Android sono quelle provocate dalle prove.

## Prestazioni

| Misura | 7.515 spese | 30.000 spese |
| --- | --- | --- |
| Avvio a freddo, activity (mediana di 5) | 755 ms | 792 ms |
| Modulo pronto | 1.230–1.286 ms | 1.683–1.802 ms |
| Scorrimento di Uscite | 0,09% jank, p99 12 ms | 0,09% jank, p99 12 ms |
| 12 cambi pagina | 0,39% jank, p99 25 ms | 0,66% jank, p99 22 ms |
| Memoria app (PSS) / renderer (RSS) | 319 / 267 MB | 321 / 291 MB |
| Heap JavaScript | 25 MB | 40 MB |
| Sostituzione dell'archivio | 2,2 s | 5,4 s, con un blocco di 950 ms |

Apertura e chiusura della tastiera: 0,77% jank, p99 21 ms. Rientro dal background: 33–55 ms, con tastiera e campo conservati.

## Non provato

- **Accesso Google reale e sincronizzazione su Firebase reale**: esclusi per non toccare la produzione. In Avanzata la sessione dell'emulatore è stata inserita direttamente, senza passare dalla schermata di accesso.
- **Blocco con impronta**: richiede la persona proprietaria del telefono.
- **Scansione scontrini, fotocamera e servizi AI**: nessuna chiave usata.
- **TalkBack, navigazione a tre pulsanti, altri telefoni e versioni di Android**. Le altre dimensioni sono state simulate sul Pixel 8.
- **Modalità aereo reale**: è stato reso irraggiungibile il server, le radio non sono state toccate.
- **Interfaccia in inglese, uso dei template, esercenti, riattivazione di un abbonamento, aggiunta di denaro, archiviazione di un fondo, scala dell'interfaccia interna**: non verificati a fondo.
- **Arrivo dei promemoria all'orario previsto**: verificata solo la programmazione.
- **Aggiornamento dell'APK dall'app e uso prolungato per ore**.
