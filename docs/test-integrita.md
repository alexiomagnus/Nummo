# Test di integrità dei dati

Cercano perdite, duplicati, alterazioni e file non ripristinabili. Usano solo dati sintetici con seme fisso, database temporanei ed emulatori con progetti `demo-*`. Il [rapporto del 27 dicembre 2026](../reports/qa/integrita-2026-12-27.md) contiene difetti, esiti e limiti.

## Livelli

| Quando | Comando | Contenuto |
| --- | --- | --- |
| Sviluppo | `npm test` (`tests/integrity.test.ts`, circa 3 s) | Regressioni, operazioni casuali su due schede, importi contro un oracolo, backup danneggiati, date e fusi |
| Prima di unire | `npm run test:integrity` dopo `npm run build:demo` (circa 25 s) | IndexedDB reale in Chromium: migrazioni, browser ucciso, spazio esaurito, due schede, interfaccia durante la scrittura |
| Prima di unire | `npm run test:emulator` (`tests/emulator/integrity.e2e.ts`) | Stesse operazioni in Standard e Avanzata, conflitti, coda offline, importazione interrotta |
| Prima di un rilascio | `npm run test:stress` (circa 30 s) e `NUMMO_INTEGRITY_VOLUME=100000 npm run test:integrity` | Da 100 a 100.000 spese |

Con le porte degli emulatori già occupate: `TZ=Europe/Rome node tests/audit/emulator.mjs`, con `--integrity` per la sola suite di integrità. Senza `dist-demo` i test dell'interfaccia risultano saltati, non superati.

Per il passaggio di proprietà esegui `node tests/emulator/roomTransfer.mjs` dalla radice. Avvia `demo-first` e `demo-second` isolati su loopback (Auth 19099 e 19100, Firestore 18180 e 18181, hub 14500 e 14501, log 14600 e 14601). Usa account sintetici, simula un’interruzione, riprende la copia e verifica autorizzazioni, revoca e rimozione della copia originale. Richiede porte libere.

## Invarianti

1. Ogni archivio che l'app può creare produce un backup che l'app sa rileggere, con gli stessi dati. Una nuova regola del lettore va quindi garantita anche in scrittura, in entrambi gli store.
2. Una scrittura riesce per intero o non cambia nulla. È confermata solo quando è sul disco o sul server.
3. La stessa richiesta ripetuta non crea un secondo record. Una modifica su una revisione superata è un conflitto.
4. Togliere un campo facoltativo in una modifica lo toglie dall'archivio, in entrambi gli store.
5. Pagamenti, saldi, Analisi e Fondi danno la stessa cifra, al centesimo, in ogni fuso.
6. Un file danneggiato è rifiutato per intero, prima di qualsiasi scrittura.

## Regole per i nuovi test

- `tests/integrity/support.ts` ha il generatore e l'oracolo. L'oracolo non importa funzioni di `src/domain`: percorre il calendario giorno per giorno con `BigInt`. Se differisce dall'app, stabilire chi sbaglia prima di toccarlo.
- Un caso casuale riporta il seme nel nome. Un fallimento si trasforma in un test con dati espliciti.
- Un nuovo tipo di dato va aggiunto a `syntheticArchive` e a `meaning`. Una nuova migrazione locale è già coperta dal ciclo sulle versioni.
- `disableNetwork` non ferma le transazioni Firestore: per simulare la chiusura usare `terminate`. L'emulatore conserva per circa un minuto i blocchi di una transazione abbandonata, quindi quel test resta per ultimo.
- Chromium tiene in memoria lo spazio residuo: impostare la quota prima di aprire il database.
