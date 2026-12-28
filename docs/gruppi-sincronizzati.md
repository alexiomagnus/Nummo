# Gruppi sincronizzati — punto di ripresa del 28 dicembre 2026

**Riprendere la discussione prima di modificare il codice.** L’utente ha chiesto di fermarsi al confronto sul nuovo flusso. Il commit `0972524` contiene la prima versione dei gruppi sincronizzati. Il commit `3b93e86` completa la fase descritta sotto. Nessun deploy di Hosting o Rules per questa fase.

## Cosa funziona nel codice

- Emma ospita in Avanzata sul proprio Firebase. Maria può partecipare in Standard, Fernando in Avanzata con un proprio progetto. Il gruppo risiede sul progetto di Emma. Gli archivi personali restano separati. Google identifica la persona tra progetti, l’UID Firebase vale nel singolo progetto e l’ID della persona nel gruppo mantiene le quote.
- Oggi Emma inserisce nome del gruppo, proprio nome e persone nella schermata «Nuovo gruppo». In «Inviti» copia un link **per persona**. L’invitato accede con Google e richiede l’accesso. Emma approva. La sessione ospite persiste sul dispositivo e può essere disconnessa da Condivise.
- La valuta deve coincidere. Nel test dell’utente l’invito era in EUR e la schermata iniziale proponeva USD. Ora i nuovi archivi propongono sempre EUR. Gli archivi esistenti conservano la valuta. Nessuna conversione tra valute nei gruppi.
- La scelta del fondo e della categoria resta personale. Il suggerimento di categoria è facoltativo. Se manca si può creare una categoria, sceglierne un’altra o lasciare la quota senza categoria. Il fondo viene movimentato dopo conferma. Alla perdita di accesso restano le proprie quote e i movimenti personali, senza lo storico altrui. Il ripristino personale preserva il gruppo e considera solo le nuove spese successive al ripristino.
- Emma può proporre il passaggio a Fernando se partecipa in Avanzata con altro progetto e stessa valuta. Fernando accetta in «Accesso» con lo stesso account Google. La copia è riprendibile, con blocco delle modifiche. Un annullamento può lasciare una copia parziale privata. Riconnessione automatica con sessione valida nel nuovo progetto, altrimenti «Continua con Google». Disponibile un link di recupero. Vedi [regole e limiti](funzionalita.md#trasferimento-di-proprietà).

## Come riprodurre e cosa resta da verificare

L’utente prova con `npm run dev` in Hybrid. Google reale, Firestore emulato, inviti circoscritti al progetto di sviluppo. In Uscite → Condivise → Gruppi sincronizzati creare il gruppo come proprietario. Usare un secondo profilo browser in Standard con un altro account e stessa valuta. [Guida Firebase](firebase-personale.md).

Controlli eseguiti durante la fase, in momenti diversi. Ultimo `npm run check` con 896 test, typecheck e build demo. Test Hybrid 11, integrazione emulatori 57, integrità 11 con una prova facoltativa saltata, stress superato. Passaggio tra due progetti demo verificato con `node tests/emulator/roomTransfer.mjs`. In Chromium con dati simulati verificati suggerimenti IT/EN a 340 e 1280 px, creazione categoria e disconnessione in italiano. Restano la prova completa con account Google reali e Android fisico. Per pubblicare servono autorizzazioni distinte per Hosting e Rules, da aggiornare nei progetti coinvolti.

## Discussione aperta — nessuna implementazione di questa parte

L’utente preferisce **nome e avatar aggiornati automaticamente** nei gruppi sincronizzati. Propone di togliere «Con chi dividi» dalla creazione, creare il gruppo con il solo proprietario e invitare dopo via link o QR. Per i gruppi personali si propone di conservare il flusso manuale.

Proposta da discutere. Chiedere solo il nome del gruppo e mostrare l’anteprima del profilo dell’host. Se manca il nome, chiederlo e proporre di salvarlo in Impostazioni → Profilo. Nella sezione Partecipanti offrire condivisione e copia di un link comune revocabile, QR dello stesso link, rigenerazione e sospensione inviti. L’host approva sempre. Nessuna lettura delle spese prima dell’approvazione. Valutare avatar compresso, foto Google con informativa, iniziale di riserva e distinzione degli omonimi.

### Ripartire da queste tre domande

1. Un nuovo membro vede tutto lo storico o solo le spese successive all’ingresso?
2. Solo l’host condivide il link o possono farlo anche i membri, lasciando l’approvazione all’host?
3. Mantenere l’aggiunta manuale anche nei gruppi sincronizzati? In approvazione l’host potrebbe associare un account a una persona già presente, preservando quote e debiti senza duplicati. Chiarire come si applica la scelta sullo storico in questo caso.

### Punti tecnici per la fase successiva

- `src/features/shared/SharedGroupEditor.tsx`, `RoomPanel.tsx`, `useRooms.ts` e `src/services/rooms.ts` gestiscono il flusso corrente. La creazione presuppone almeno un’altra persona. Verificare anche `src/domain/sharedExpense.ts` e le due copie delle Rules prima di consentire un host solo.
- `src/services/roomInvitation.ts` codifica la persona nel link. Distinguere il futuro invito comune dai link di recupero per il cambio host. Definire compatibilità dei vecchi link, revoca, richieste simultanee e autorizzazioni lato Rules. Un eventuale limite allo storico va applicato anche alle letture sul server.
- `src/features/settings/preferences.ts` conserva il nome sul dispositivo, comune alle modalità. L’immagine ha un ambito proprio in `ProfileImageCard.tsx`. Definire come evitare sovrascritture tra dispositivi o account e informare prima della condivisione. Conservare gli ID anche se cambia il profilo. Valutare il QR nel rispetto del vincolo sulle dipendenze.
