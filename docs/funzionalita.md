# Regole funzionali

## Spese e abbonamenti

- Gli importi usano le policy di dominio. I campi bloccano l'inserimento al limite, con `amountInputFits` per importi e `clipToLength` per i testi. I limiti UI possono essere più restrittivi del formato persistito (per esempio Esercente). Una data vuota vale oggi alla validazione.
- Le occorrenze sono calcolate fino alla data richiesta. L'indice di pagamento (0–4999) è stabile e identifica prezzi, cambi di calendario e pagamenti esclusi. Usare `scheduleDates`, `scheduleDateAt` e `recurrenceAt` per le serie. I cambi di frequenza decorrono dal prossimo rinnovo, sostituiscono l'eventuale cambio futuro e possono cambiare la frequenza di base prima del primo pagamento.
- `expense_date` è l'inizio e `first_payment_date` il primo addebito dopo una prova. Gli importi restano positivi. Lo stato di prova è derivato. La prima data è modificabile finché futura. Una prova consolidata non si rimuove e una serie ordinaria non riceve prove retroattive.
- Pausa e annullamento possono decorrere da oggi o da una data precedente che rispetta l'inizio e l'ultimo cambio. L'effetto parte dalle occorrenze successive, con anteprima dei pagamenti rimossi. La riattivazione vale da oggi. L'eliminazione di un singolo pagamento aggiorna `skipped_payments` senza rinumerare gli altri. Conservare questi dati anche durante l'editing.
- Firestore compatta prezzi, `calendar_changes`, `status_changes` e `skipped_payments` secondo lo schema del documento. Dominio e backup usano array. Consultare `recurrence.ts`, `subscription.ts`, `skippedPayments.ts` e `pricing.ts` per i limiti e testare i massimi contro le Rules.
- Nuova spesa mostra tre schede distinte: Abbonamento con frequenza, Prova gratuita e Prezzo promozionale. Le ultime due sono visibili solo per un abbonamento. Il link `#nuova` precompila solo i campi presenti quando i dati sono pronti, risolve categoria e fondo per nome e viene consumato una volta. Il salvataggio resta esplicito.
- I template richiedono l'importo e precompilano il modulo senza creare spese. L'esercente del template resta un nome. La funzione è disattivabile senza eliminare i dati.

## Categorie, esercenti e icone

- Categorie con ID stabili e nomi unici (`categoryNames` in Firestore). Creazione nella pagina Categorie. «Nessuna categoria» è l'opzione iniziale senza preferenza. La spesa richiede una categoria al salvataggio, le liste possono restare senza.
- Le cinque predefinite si creano al primo archivio vuoto confermato. «Ripristina le categorie predefinite» aggiunge solo quelle mancanti per nome nella lingua corrente. Una categoria usata da spese o serie è protetta da eliminazione con verifica alla conferma. Template e liste possono presentare una categoria mancante.
- Ritirare le icone dal selettore con `retiredCategoryIcons`, preservando record, backup e disegno. Allineare gli ID delle Rules e i set iconografici con `tests/categoryIcons.test.ts`. Le icone storiche ritirate restano valide tramite il contorno.
- L'esercente è facoltativo. La chiave normalizzata identifica il nome. La prima grafia mostrata si conserva fino a rinomina esplicita. Creare nuovi esercenti insieme alla spesa che li usa. L'unione aggiorna i riferimenti e l'eliminazione li rimuove conservando le spese. Locale in transazione, Firestore in gruppi ripetibili di revisioni con eliminazione del vecchio esercente per ultima. Frequenza e recenza sono derivate.

## Fondi e liste

- Fondi facoltativi. Saldo, ricarica, budget e spesa sono distinti. La data iniziale del fondo è immutabile e le ricariche sono calcolate. Attivare una ricarica per un giorno già trascorso la fa partire dal mese successivo. I piani compatti di Firestore diventano array nel backup.
- Aggiungi e Trasferisci usano fondi attivi con dati di saldo. I dati di saldo si conservano e i movimenti si possono eliminare da «Tutte le operazioni». Il riepilogo mostra i totali del mese ed evita il saldo disponibile nel modulo spesa. Un fondo usato si archivia. Ricontrollare spese e movimenti prima di eliminare.
- Conservare `settings/budget`, `general_budget` e relativi decoder e operazioni di backup per compatibilità. Il budget generale è fuori dall'interfaccia.
- Liste e prodotti si aggiornano con ultima scrittura vincente. «Registra spesa» dalla lista con prodotti crea una sola spesa ed archivia la lista nella stessa transazione. Usa il nome, la categoria e il fondo impostati nella lista. Il fondo preferito è uno solo, per Nuova spesa e per l’editor di una nuova lista (la chiave separata delle liste non è più letta). Nuova lista e Modifica lista scelgono cosa fare dei prodotti non spuntati (`unchecked`: `include` nella spesa o `move` in una nuova lista, con un controllo a due schede); il predefinito, «Prodotti non acquistati» in Impostazioni → Funzionalità (`listUnchecked`), è «include» e vale per le liste nuove o salvate senza scelta. Il campo è opzionale nelle Rules. Eliminare la spesa lascia la lista archiviata. Il backup conserva i prodotti come array. Nascondere la destinazione Liste conserva i dati.
- Aggiunta rapida dei prodotti nel flusso, anche con Invio. Spunta immediata. Nuova lista, Modifica lista e Modifica prodotto usano schermi con Indietro. Collaudare registrazione e archiviazione con le [fixture](testing/README.md).

## Scontrini

- Solo AI opzionale di base spenta, configurata da Lista scontrini. Provider BYOK OpenAI, Gemini e Claude. Il browser chiama direttamente la destinazione scelta dopo consenso. Chiavi in `nummo.receiptAi.keys.v1`, mai in log, URL, bundle, Firestore o backup. La richiesta modelli usa la chiave nell'header e la scelta avviene dalla lista del provider.
- La foto resta in memoria. Validare il JSON con `parseAiReceipt`. Un errore permette di riprovare. La revisione conserva gli stati trovato, incerto e mancante. Propone una categoria esistente e mette il negozio nell'Esercente. Chiedere conferma prima di sostituire campi compilati.
- Solo «Salva» crea la spesa e conserva i dati strutturati dello scontrino con gli eventuali prodotti e sconti. Le foto non entrano nell'archivio. Nessun OCR, proxy, provider compatibile generico o estensione a liste e prodotti senza richiesta.

## Uscite e Analisi

- Su smartphone Ciambella e Blocchi si adattano allo spazio sopra la navigazione. Legenda e andamento si raggiungono scorrendo. Il grafico a Barre mantiene tutte le categorie nel flusso della pagina.
- Uscite contiene le viste Spese e Abbonamenti. Ricerca e filtri conservano lo stato aprendo un dettaglio. In Spese, «Speso nel mese» (con la nota «Abbonamenti esclusi», perché Analisi li somma) riepiloga il mese selezionato secondo i filtri attivi. La ricerca per nome attraversa tutti i mesi e mostra il totale dei risultati quando ne trova almeno uno. In Abbonamenti la scheda del mese mostra il totale secondo i filtri attivi, anche a zero, e apre il dettaglio dei pagamenti. Il filtro Categoria mostra l'icona e la voce «Tutte le categorie».
- In Analisi il tipo di grafico (ciambella, barre, blocchi) si sceglie con tre icone accanto al totale, non tra i filtri: il grafico sale nello schermo. Aprire «Filtri» non ne cambia la dimensione. Analisi mostra un solo totale del periodo con date e numero di transazioni. Separare aggregazione completa e proiezione visiva. La legenda e la tabella mantengono la corrispondenza con i colori deterministici delle categorie. Tradurre solo le serie sintetiche. I gruppi virtuali non si salvano.
- Nei campi importo la virgola (o il punto) appena digitata dopo le cifre intere aggiunge `00` e li seleziona: le cifre successive li sostituiscono (`AmountInput`, `padDecimals`). Il testo resta quello che `parseAmountMinor` già leggeva.
- «Pagina iniziale» (Impostazioni → Funzionalità, `startPage`) sceglie dove si apre l'app: Nuova spesa di default, poi Uscite, Analisi, Fondi, Liste. Con Liste disattivata si apre Nuova spesa.
