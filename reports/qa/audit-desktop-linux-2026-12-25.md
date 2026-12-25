# Audit QA di Nummo su desktop Linux

Data: 25 dicembre 2026. Revisione `6a2cb56`, versione 1.0.17. Nessuna modifica al codice sorgente e nessun accesso a dati personali o di produzione.

## Sintesi

Nessun problema critico: nessun crash, nessuna perdita o duplicazione di spese. I problemi confermati sono 10: **1 High, 4 Medium, 5 Low**.

| ID | Gravità | Problema |
| --- | --- | --- |
| [A1](#a1) | High | "Riattiva" con "Come prima" non funziona sugli abbonamenti ordinari e non dice perché |
| [M1](#m1) | Medium | Un backup reale non si può unire su un profilo nuovo |
| [M2](#m2) | Medium | Spazio non attiva interruttori, radio, caselle e voci di menu |
| [M3](#m3) | Medium | Il salvataggio rallenta in proporzione all'archivio (2-4 s con 50.000 spese) |
| [M4](#m4) | Medium | Lo sfondo predefinito usa il 20-40% di un core a pagina ferma |
| [B1](#b1) | Low | L'avviso a comparsa copre per 5 s i controlli in fondo |
| [B2](#b2) | Low | "Fatto" esce dallo schermo in Impostazioni fino a 340 px |
| [B3](#b3) | Low | Un errore IndexedDB imprevisto appare grezzo e in inglese |
| [B4](#b4) | Low | ARIA e zoom: `aria-expanded` fuori posto, frecce assenti nei radio, zoom bloccato |
| [B5](#b5) | Low | "Mostra suggerimenti" descrive meno pagine di quelle che controlla |

**Aggiornamento del 25 dicembre**: le descrizioni sotto si riferiscono alla revisione controllata. Le correzioni sono nel codice, non ancora pubblicate, e riprovate su Chromium e Firefox.

| ID | Stato |
| --- | --- |
| A1, M1, M2, B1, B2, B3, B5 | Corretti |
| M3 | Corretto. Cinque salvataggi a 50.000 spese: 249-292 ms su Chromium, 218-301 ms su Firefox |
| M4 | Non modificato: lo sfondo sempre attivo di base è una scelta del proprietario (`5833575`) |
| B4 | Corretti `aria-expanded` e frecce nei radio. Il blocco dello zoom resta: è una richiesta del proprietario |

In B4, `aria-expanded` mancava anche sul pulsante interno, contrariamente a quanto scritto sotto.

## Ambiente e metodo

- Arch Linux 7.3.10, Hyprland (Wayland), schermo 1920×1080 a 60 Hz con scala 1,25, 16 thread, 14 GB di RAM. Node 26.15.1.
- Chromium 159.0.8154.112 di sistema. Firefox nella build fornita da Playwright, non il Firefox 162.0.2 di sistema.
- Stack: Expo 58, React 19.3, React Native Web 0.21, Paper 5.15, IndexedDB in Standard, Firebase 13 in Avanzata.
- Export web di produzione in backend `emulator`, creato fuori dal repository. Server locale con gli header di `firebase.json`, CSP compresa. Per Avanzata la CSP è stata tolta, perché blocca gli emulatori su `http://127.0.0.1`.
- Profili browser temporanei. Emulatori Auth e Firestore separati su porte alternative. Quelli già attivi sul computer non sono stati usati.
- Gli esiti sono stati verificati nell'interfaccia e leggendo IndexedDB o Firestore emulato. I totali sono stati confrontati con un calcolo indipendente dal codice dell'app.
- Quasi tutte le prove sono in modalità headless. Le finestre Wayland reali sono state usate per CPU, memoria e scorrimento.

## Problemi confermati

<a id="a1"></a>
### A1. High: "Riattiva" con "Come prima" non funziona

**Passaggi**
1. Aprire un abbonamento annullato senza cambi di frequenza, per esempio "Palestra" in `docs/testing/nummo-prova-completa-v13.json`.
2. Premere "Riattiva", scegliere "Come prima", confermare.

Succede anche annullando un abbonamento e riattivandolo lo stesso giorno. In quel caso "Come prima" è la scelta iniziale e l'unica ammessa.

**Atteso**: l'abbonamento torna attivo con il calendario originale.
**Effettivo**: il dialogo resta aperto senza messaggi. L'indicatore in alto diventa "Problema con i dati" e l'errore "Spesa non valida." resta sotto il dialogo. I dati non cambiano. Un annullamento fatto per sbaglio non si può quindi correggere lo stesso giorno.

**Evidenze**: riprodotto su Chromium e Firefox, con due abbonamenti e due date di annullamento. `status_changes` resta `[{"date":"2026-12-01","status":"cancelled"}]`. "Da questo giorno" funziona. [Schermata](evidenze/desktop-A1-riattiva-come-prima.png).

**Componenti**: `src/domain/reactivation.ts`, `changeStatus` in `src/features/workspace/Workspace.tsx`, `readData` in `src/domain/contract.ts`.

**Causa**: `applyReactivation` restituisce `calendar_changes: []` quando il calendario non cambia. `changeStatus` lo aggiunge sempre ai dati, ma gli schemi 1 e 2 ammettono solo il campo assente. Verificato sul dominio: la stessa richiesta è accettata senza il campo e rifiutata con `[]`. Dal codice, lo stesso ramo serve anche "Da questo giorno" quando il giorno è già sul calendario (caso non provato).

**Soluzione**: inviare `calendar_changes` solo se non è vuoto. Aggiungere un test che passi il risultato di `applyReactivation` a `parseExpenseRequest`: i test attuali controllano le due parti separatamente. Mostrare l'errore dentro il dialogo.

<a id="m1"></a>
### M1. Medium: un backup reale non si può unire su un profilo nuovo

**Passaggi**
1. Usare Nummo con le categorie predefinite e scaricare il backup JSON.
2. Aprire Nummo in un altro browser o profilo.
3. In Archiviazione e backup importare il file.

**Atteso**: "Unisci ai dati esistenti" disponibile.
**Effettivo**: "Impossibile unire il backup. 11 elementi sono diversi dai dati salvati. Alimentari • Casa • Intrattenimento • altri 8". Resta solo "Sostituisci tutti i dati".

**Impatto**: su un profilo vuoto "Sostituisci" ripristina tutto correttamente (verificato campo per campo). Se sul nuovo dispositivo c'è già qualche spesa, l'unione è impossibile e la sostituzione la elimina.

**Evidenze**: [schermata](evidenze/desktop-M1-unione-bloccata.png), su entrambi i browser.

**Componenti**: `planImport` in `src/domain/backup.ts`, `src/features/backup/BackupActions.tsx`.

**Causa**: ogni archivio crea le categorie predefinite con ID casuali. L'import considera conflitto un nome uguale con ID diverso. Il commento nel codice indica che la regola è voluta per i file.

**Soluzione**: usare nell'import la funzione `alignCategoriesByName`, già impiegata dal trasferimento tra modalità, segnalando nel riepilogo le categorie abbinate.

<a id="m2"></a>
### M2. Medium: Spazio non attiva i controlli non pulsante

**Passaggi**: portare il focus con Tab su un interruttore, un radio, una casella di prodotto o una voce di menu, poi premere Spazio.

**Atteso**: il controllo cambia stato. **Effettivo**: non succede nulla. Invio funziona.

| Controllo | Spazio | Invio |
| --- | --- | --- |
| Interruttore (Impostazioni) | no | sì |
| Radio (Spese/Abbonamenti, colore) | no | sì |
| Casella di un prodotto | no | sì |
| Voce di menu (filtro Categoria) | no | sì |

**Evidenze**: stesso esito su Chromium e Firefox.

**Componenti**: `src/components/StateLayerPressable.tsx` e i controlli che usano `Pressable` con questi ruoli.

**Causa**: `isValidKeyPress` in `react-native-web/dist/modules/usePressEvents/PressResponder.js` accetta Spazio solo per i pulsanti.

**Soluzione**: gestire Spazio in un punto condiviso per `switch`, `radio`, `checkbox` e `menuitem`, impedendo lo scorrimento della pagina.

<a id="m3"></a>
### M3. Medium: salvataggio proporzionale all'archivio

**Passaggi**: importare un archivio sintetico grande e salvare una spesa.

**Atteso**: tempo quasi costante. **Effettivo**: cinque salvataggi consecutivi per archivio, dal clic al modulo vuoto.

| Spese | Browser | Tempi (ms) |
| --- | --- | --- |
| 1.000 | Chromium | 179-264 |
| 10.000 | Chromium | 629-914 |
| 50.000 | Chromium | 2.235-3.006 |
| 50.000 | Firefox | 1.224-1.436 |

Nella serie completa di misure, un salvataggio singolo a 50.000 spese è arrivato a 4,3 s su Chromium e 2,2 s su Firefox.

**Componenti**: `commit` e `refresh` in `src/services/localStore.ts`.

**Causa**: dopo ogni scrittura `commit` attende la rilettura completa delle spese. A 50.000 il solo `getAll` ha richiesto circa 1,8 s su Chromium. La spesa è già salvata, ma il modulo aspetta. Con poche migliaia di spese l'effetto è trascurabile.

**Soluzione**: aggiornare gli osservatori con i soli record modificati, lasciando la rilettura completa alle altre schede e agli import.

<a id="m4"></a>
### M4. Medium: CPU a riposo con lo sfondo predefinito

**Passaggi**: aprire Nuova spesa in una finestra Wayland e non toccare nulla.

Percentuale di un core, somma di tutti i processi del browser, due campioni da 5 s:

| Configurazione | Chromium | Firefox |
| --- | --- | --- |
| Particelle al 40% (predefinita) | 28,7 / 21,3 | 26,7 / 2,8 |
| Intensità 0% | 1,4 / 0 | 2,6 / 4 |
| Predefinita, arresto dopo 15 s | 0 / 0 | 0 / 1,2 |

Una prima misura da 6 s aveva dato 39,6% su Chromium e 29,8% su Firefox. Il secondo campione di Firefox è anomalo e non spiegato: la finestra potrebbe non essere stata visibile.

**Atteso**: consumo vicino a zero a pagina ferma. **Effettivo**: consumo continuo, rilevante a batteria.

**Causa**: il canvas ridisegna fino a 30 volte al secondo. "Ferma le animazioni dopo 15 secondi" risolve, ma è spenta di base. È una scelta di progetto già nota.

**Componenti**: `src/components/Orbs.tsx`, `src/theme/background.ts`, `src/features/settings/preferences.ts`.

**Soluzione**: attivare l'arresto di base per chi non ha ancora scelto.

<a id="b1"></a>
### B1. Low: l'avviso copre i controlli in fondo

**Passaggi**: importare un backup, aprire Uscite → Abbonamenti a 1280×800, scorrere in fondo e premere "Annullati (1)" al centro.

**Atteso**: la sezione si apre. **Effettivo**: il clic cade sull'avviso, che copre circa un terzo del pulsante. Un clic automatico al centro ha atteso 2,5-2,7 s. Lo stesso avviso copre anche il centro di "Riattiva" subito dopo un annullamento. [Schermata](evidenze/desktop-B1-avviso-copre-controllo.png).

**Componente e causa**: `src/components/SnackbarHost.tsx`, durata fissa di 5 s sopra il contenuto.

**Soluzione**: su desktop spostare l'avviso in un angolo o riservare spazio in fondo al pannello.

<a id="b2"></a>
### B2. Low: "Fatto" tagliato in Impostazioni

**Passaggi**: aprire Impostazioni con una finestra larga 320 px, equivalente a 1280 px con zoom al 400%.

**Atteso**: pulsante intero. **Effettivo**: arriva a 341 px e viene tagliato, fino a 340 px di larghezza. In inglese capita a 320 px in Notifications. [Schermata](evidenze/desktop-B2-fatto-320px.png).

**Componente e causa**: `src/components/PageHeader.tsx` riduce il titolo solo oltre 16 caratteri.

**Soluzione**: ridurre il titolo in base allo spazio misurato, per esempio con `useFittingText`.

<a id="b3"></a>
### B3. Low: errore tecnico grezzo

**Passaggi**: guasto indotto, annullando la transazione IndexedDB durante la scrittura della spesa.

**Atteso**: messaggio tradotto. **Effettivo**: "Failed to execute 'objectStore' on 'IDBTransaction': The transaction has finished." La bozza resta e non si perde nulla. Se il guasto arriva dopo la scrittura, il messaggio è quello corretto. Non è emerso nell'uso normale. [Schermata](evidenze/desktop-B3-errore-grezzo.png).

**Componente e causa**: `run` in `src/services/localDatabase.ts` inoltra anche le eccezioni del browser.

**Soluzione**: convertire le `DOMException` nel messaggio `saveFailed` o `readFailed`.

<a id="b4"></a>
### B4. Low: rilievi ARIA e zoom

**Passaggi**: axe-core su dieci schermate, nei due temi, più prove con le frecce. **Atteso**: nessuna violazione. **Effettivo**:

- `aria-expanded` su un contenitore senza ruolo in Uscite, Analisi e Categorie, oltre che sul pulsante. Il punto di origine è il contenitore di `Button` di Paper (`src/components/Button.tsx`).
- Le frecce non spostano la scelta nei gruppi radio, e ogni radio è una fermata di Tab (`src/components/SegmentedButtons.tsx`).
- `user-scalable=no` in `public/index.html` impedisce lo zoom con le dita. Non riguarda lo zoom del browser desktop.

Nessuna violazione di contrasto rilevata.

**Soluzione**: passare `aria-expanded` al solo pulsante, adottare lo schema radio con un'unica fermata di Tab, rivalutare il blocco dello zoom.

<a id="b5"></a>
### B5. Low: descrizione incompleta di "Mostra suggerimenti"

**Passaggi**: spegnere l'interruttore e aprire Liste e Archiviazione e backup.

**Atteso**: testo che elenca le pagine coinvolte. **Effettivo**: dice "Uscite, Fondi e Categorie", ma nasconde i suggerimenti anche in Liste e Archiviazione e backup.

**Componenti e causa**: testo non aggiornato in `src/features/settings/SettingsPage.tsx` e `src/i18n/en.ts`. **Soluzione**: usare una frase senza elenco.

## Prestazioni

Dati sintetici, build di produzione, senza rallentamento della CPU. Più misure giravano insieme: i valori sono indicativi e differenze sotto 100 ms non vanno interpretate. L'avvio è la mediana di tre caricamenti, le altre voci sono misure singole.

| Misura (ms) | 100 | 1.000 | 10.000 | 50.000 | 10.000 Firefox | 50.000 Firefox |
| --- | --- | --- | --- | --- | --- | --- |
| Avvio, modulo pronto | 590 | 855 | 1.112 | 3.737 | 1.525 | 2.505 |
| Primo contenuto (FCP) | 244 | 280 | 152 | 148 | 637 | 495 |
| Import, anteprima | 256 | 364 | 685 | 1.957 | 593 | 1.642 |
| Import, scrittura | 726 | 1.320 | 2.481 | 7.077 | 2.130 | 8.722 |
| Apertura di Uscite | 46 | 149 | 74 | 92 | 141 | 120 |
| Apertura di Analisi | 116 | 222 | 62 | 51 | 164 | 96 |
| Apertura di Fondi | 156 | 79 | 61 | 46 | 108 | 50 |
| Apertura di Liste | 61 | 46 | 52 | 43 | 51 | 67 |
| Ricerca, evento più lento | 40 | 48 | 32 | 32 | 56 | 80 |
| Ordinamento per importo | 67 | 139 | 76 | 117 | 114 | 90 |
| Mese precedente | 43 | 88 | 57 | 87 | 146 | 72 |
| Long task massimo all'import | 307 | 281 | 381 | 1.540 | n.d. | n.d. |
| Heap JS dopo l'avvio (MB) | 11,0 | 12,6 | 17,5 | 41,5 | n.d. | n.d. |

- La colonna da 100 spese usa un archivio senza spese nel mese corrente. Le altre ne hanno 214 (1.000) o 1.371 (10.000 e 50.000).
- **Scorrimento**: 16,7 ms per fotogramma al 95° percentile su Chromium headless. In finestra Wayland 16,7 ms su Chromium e 17 ms su Firefox, senza scatti. Su Firefox headless con 10.000 spese, un fotogramma oltre 50 ms.
- **Import di 50.000 spese**: la pagina si blocca fino a 1,5 s per volta. Accettabile per un'operazione rara.
- **Memoria**: 510 MB su Chromium e 564 MB su Firefox per l'intero browser (PSS).
- **Memory leak**: non rilevato. In 40 cicli su quattro sezioni con apertura di un dettaglio, heap da 22,2 a 23,5 MB. Nodi DOM stabili (2.465 → 2.521).
- **Rendering superflui**: le liste lunghe restano a circa 1.700 nodi DOM. Non è stato usato il profiler di React.

## Test superati

| Area | Esito |
| --- | --- |
| Suite del progetto | Typecheck, 743 unit test, 40 test su emulatore e Rules, 11 test hybrid |
| Spese | 26/26 su entrambi i browser: CRUD, importi limite e non validi, HTML ed emoji, raffica di clic, ricerca, filtri, bozza, link `#nuova` |
| Categorie, esercenti, template, fondi | 17/17 su Chromium. Su Firefox 15/17 nella suite, vedi sotto |
| Liste e abbonamenti | Registrazione unica con doppio clic, prodotti spostati, prezzi mancanti, 31 gennaio, prova, promozione, annullamento, eliminazione di un pagamento |
| Calcoli | 12/12 su entrambi: 4 archivi, fino a 12 mesi, Uscite e Analisi uguali al calcolo indipendente |
| Import ed export | Ripristino con "Sostituisci" identico campo per campo, reimport senza duplicati, CSV, formule neutralizzate, file non validi rifiutati, eliminazione totale |
| Persistenza | Refresh, chiusura forzata (`kill -9`) subito dopo il salvataggio, 25 salvataggi consecutivi |
| Più schede | Aggiornamento immediato, modifica ed eliminazione concorrenti rifiutate senza sovrascrivere |
| Guasti | Transazione annullata, IndexedDB assente, record corrotto, preferenze corrotte |
| Offline e PWA | Avvio e salvataggio senza server, ritorno in rete, manifest valido, service worker e cache attivi |
| Date | Fuso di Los Angeles a cavallo d'anno: vale la data di Roma |
| Avanzata (emulatore) | 7/7 su entrambi: accesso, estraneo rifiutato, tempo reale, coda offline inviata una sola volta, conflitto, refresh |
| Layout | 13 pagine per 10 dimensioni, da 320×568 a 2560×1080. Chiaro in italiano, scuro in italiano e inglese. Uscite in inglese non coperta |
| Ridimensionamento | Editor, calendario, lista e fondo aperti: testo conservato e azioni raggiungibili |
| Tastiera e movimento | Ordine Tab, focus visibile, Esc, Indietro, focus nei dialoghi, movimento ridotto |
| Wayland | Finestre native (non XWayland) a scala 1,25, senza problemi specifici |

## Test falliti

- **Prodotto**: riattivazione "Come prima" (A1), unione su profilo nuovo (M1), Spazio e frecce (M2, B4), axe (B4), larghezza a 320 px (B2), avviso sopra i controlli (B1).
- **Attribuiti allo script**: trasferimento ed eliminazione di un movimento su Firefox. La suite controllava prima della fine della scrittura. Ripetuti da soli con attese più lunghe, sono riusciti.
- La suite abbonamenti segnava superata la riattivazione senza controllare lo stato finale. Il controllo mirato ha rivelato A1.

## Test non eseguiti

- Firebase, Google e Hosting reali: esclusi per non toccare la produzione.
- Scansione con AI: richiede una chiave e un servizio esterno.
- Notifiche push e blocco con impronta: non configurati o non disponibili nell'ambiente.
- Installazione effettiva della PWA e aggiornamento da una versione pubblicata alla successiva.
- Esaurimento reale del disco: simulato annullando la transazione.
- Firefox di sistema, X11, altri ambienti desktop, scale diverse da 1,25, lettori di schermo.
- Sessioni di ore e profiling dei rendering di React.

## Interventi consigliati

1. **A1**: correggere "Come prima" e mostrare l'errore nel dialogo. Correzione piccola, funzione oggi inutilizzabile.
2. **M1**: abbinare le categorie per nome nell'import. La funzione esiste già.
3. **M2** e frecce di **B4**: gestione condivisa della tastiera.
4. **M4**: arresto dello sfondo attivo di base.
5. **M3**: aggiornamento incrementale dopo il salvataggio.
6. **B1**, **B2**, **B3**, **B5** e il resto di **B4**.
