# Integrità e affidabilità dei dati

27 dicembre 2026, checkout `a4dada2` con le correzioni descritte sotto, online dal commit `1494d1b`. Solo dati sintetici, database temporanei ed emulatori.

## Esito

Trovati **8 difetti** nell'app: **0 Critical, 5 High, 2 Medium, 1 Low**. Tutti riprodotti con un test che falliva, corretti e coperti da regressioni. Un nono intervento è una protezione: un backup non rileggibile non viene più dato per riuscito.

Cinque difetti hanno lo stesso effetto: un solo dato rendeva l'**intero** backup non ripristinabile, e l'esportazione diceva comunque "Backup completo esportato". Chi avesse poi cancellato i dati li avrebbe persi. Calcoli, transazioni e migrazioni non hanno mostrato errori.

## Difetti

| ID | Gravità | Problema e rischio | Causa | Correzione |
| --- | --- | --- | --- | --- |
| D1 | High | Standard: togliere una spesa da un viaggio, o l'importo in valuta, non aveva effetto e non dava errore. Totali del viaggio sbagliati. | `updateExpense` conservava i campi assenti, Firestore li elimina | `localStore.ts` elimina `trip_id` e `original` |
| D2 | High | Standard: con la valuta cambiata in un'altra scheda si salvava una spesa nella valuta precedente. Backup inutilizzabile. | Controllo presente solo nelle Rules | Verifica nella transazione per spesa, inserimento rapido e lista |
| D3 | High | Due fondi con lo stesso nome, creati da due schede o dispositivi, rendevano il backup inutilizzabile. | Nome controllato solo dall'interfaccia, ma imposto dal lettore | Controllo nei due store. Il lettore accetta omonimi con ID diversi |
| D4 | High | Un backup fatto in un fuso più a est, o con l'orologio avanti, era rifiutato finché la data non arrivava. Con l'orologio indietro rispetto al server si bloccava la copia di recupero. | Date confrontate con l'orologio di chi legge | Date civili fino a UTC+14, come nelle Rules. Creazione futura letta. In Avanzata è rifiutata prima di scrivere |
| D5 | High | Avanzata: una spesa in coda offline con un esercente eliminato altrove rendeva il backup inutilizzabile. | Il file nominava un esercente assente | L'esportazione ricostruisce il nome dall'ID |
| D6 | Medium | Standard: creare "ßtore" dalla pagina Esercenti bloccava lettura degli esercenti, esportazione e importazione. Nel modulo spesa era solo rifiutato. | "ß" diventa "SS" con la maiuscola e il nome non corrisponde più all'ID | Il nome resta come digitato quando la maiuscola cambia le lettere |
| D7 | Medium | Standard: due schede potevano superare 500 prodotti in una lista. Backup inutilizzabile. | Limite controllato solo dall'interfaccia | Controllo nella transazione, con errore visibile |
| D8 | Low | Standard: una modifica incoerente del calendario avrebbe salvato una riga illeggibile. Non raggiungibile dall'interfaccia. | Riga unita non riverificata | Verifica prima di scrivere |

**Protezione**: `saveBackup` rilegge il file appena creato. Se non si può ripristinare, il file resta all'utente ma compare un errore e non vale come ultimo backup.

## Analisi

- **Standard**: IndexedDB `nummo-local`, 7 migrazioni e 15 archivi. Ogni scrittura è una transazione `strict` su tutti gli archivi, con revisioni e avviso alle altre schede.
- **Avanzata**: Firestore con Rules, transazioni per le modifiche e coda dell'SDK per le nuove spese. Importazione e sostituzione procedono a gruppi ripetibili.
- **Derivati**: pagamenti, ricariche e saldi si calcolano e non si salvano, quindi non accumulano errori.
- **Riferimenti pendenti previsti**: spese di viaggi, categorie o fondi eliminati e liste con spesa eliminata restano leggibili. Chat e categorie preferite non sono nel backup per scelta.
- **Lacune precedenti**: IndexedDB era provato quasi solo con un database in memoria. Mancavano confronto fra i due store, oracolo indipendente, interruzioni reali, dati casuali e la verifica che ogni archivio fosse ripristinabile.

Gli invarianti sono nella [guida](../../docs/test-integrita.md).

## Esecuzione

| Suite | Superati | Falliti | Altro |
| --- | ---: | ---: | --- |
| `npm run check`: tipi, test, build demo | 887 (842 esistenti, 45 nuovi) | 0 | |
| `npm run test:integrity`: Chromium | 11 | 0 | 1 saltato senza variabile, superato a parte con 100.000 spese |
| Emulatore: suite esistente | 47 | 0 | |
| Emulatore: integrità | 9 | 0 | |
| `npm run test:stress`: 100, 1.000, 10.000, 50.000, 100.000 | 5 | 0 | |
| `npm run test:hybrid` | 11 | 0 | |
| `tests/audit/domain.test.ts` | 7 | 0 | 1 TODO: R3, rischio già accettato |
| Audit browser con scritture in coda | superato | 0 | Script aggiornato: la scelta della valuta copriva il modulo |

Sul codice originale falliscono 8 dei 45 nuovi test rapidi, uno per ogni regressione. I conteggi degli emulatori comprendono il test padre.

## Scenari

| Area | Superato | Non eseguito |
| --- | --- | --- |
| Relazioni | Creazione, modifica, eliminazione, riferimenti mancanti, ID duplicati | |
| Denaro | Importi non validi, prezzi, annullamenti, pagamenti esclusi, saldi, budget, coerenza fra pagine | Cambi di frequenza e prove gratuite contro l'oracolo: coperti solo dai test esistenti |
| Interruzioni | Browser ucciso durante salvataggi e ripristino, pagina chiusa, spazio esaurito, errore a metà scrittura | Interruzione di corrente, disco guasto |
| Concorrenza | Due schede reali, due client, doppia pressione, richieste ripetute | Due dispositivi fisici |
| Migrazioni | Dalle versioni 1-6, fallita, archivio più recente | |
| Avanzata | Conflitti, coda offline, chiusura a metà importazione, Rules, account estraneo | Accesso Google reale, scadenza reale, quota del progetto |
| Modalità | Da Standard ad Avanzata e ritorno, ripetizione | Trasferimento interrotto dall'interfaccia |
| Backup | Andata e ritorno, 1.200 file danneggiati, file troncati, unione, CSV | Selettore file su Android |
| Tempo | Fine mese e anno, bisestile, ora legale, 7 fusi | Cambio di fuso su un telefono |
| Volume | 100.000 spese in memoria e su IndexedDB | 100.000 spese su Firestore, scorrimento dell'elenco a quel volume |

Non applicabile: sincronizzazione automatica fra le modalità, che il progetto non prevede.

## Rischi residui

- **Archivi già colpiti**: D2 e D6 non riparano i dati salvati prima. Ora l'esportazione avverte invece di tacere. Una spesa rimasta in un viaggio per D1 va tolta di nuovo.
- **Avanzata, più di 500 prodotti**: due dispositivi offline possono ancora superarli, perché le Rules non contano i documenti. L'esportazione avverte.
- **Cache Firestore in memoria**: chiudendo la pagina le scritture in attesa si perdono (verificato). Con la cache persistente vengono inviate alla riapertura.
- **Dimensione**: 100.000 spese producono 56,7 MB su un limite di 64. Oltre circa 110.000 il backup non è reimportabile e l'app ora lo segnala.
- **Browser**: può eliminare i dati di Standard se manca spazio e la protezione non è concessa. Serve un backup esterno.
- **R3**: totali oltre circa 90.000 miliardi, già accettato.
- **Safari, Firefox e WebView Android** non sono stati provati.

## Raccomandazioni

1. Dopo la pubblicazione il proprietario ha riferito che il salvataggio di una spesa riesce e che reimportare un backup già presente risponde "niente da aggiungere". Ancora da confermare su Pixel: chiusura forzata durante un salvataggio.
2. Eseguire `test:integrity` e `test:emulator` quando cambia l'accesso ai dati, `test:stress` prima di un rilascio.
3. Per ogni nuovo vincolo del lettore dei backup, aggiungere lo stesso vincolo in scrittura.

## File modificati

- **App**: `src/services/localStore.ts`, `src/services/firestoreStore.ts`, `src/domain/` (`backup`, `contract`, `currency`, `firestore`, `merchant`, `policy`), `src/features/backup/BackupActions.tsx`, `src/i18n/en.ts`. Rules, formato del backup e schema locale invariati.
- **Test**: `tests/integrity.test.ts`, `tests/integrity/`, `tests/emulator/integrity.e2e.ts`, `tests/audit/emulator.mjs`, `tests/audit/browser.mjs`, `scripts/chromium.mjs`, `package.json`.
