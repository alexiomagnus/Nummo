# Gruppi sincronizzati — stato al 31 dicembre 2026

Comportamento in [Regole funzionali](funzionalita.md#gruppi-sincronizzati), struttura in [Architettura](architecture.md). Online dal 29 dicembre su `nummo-6b6e2` (Hosting `4b21d2c`, Rules `4fa81f8`). L’APK 1.0.23, che apre gli inviti, è pubblicato.

## Decisioni dell’utente (28 dicembre)

- Si entra solo con link o QR comune, mai scrivendo nomi a mano. Per chi non ha un account ci sono i gruppi personali. Così non serve associare un account a un nome e nessuna quota passata entra nelle Uscite di chi arriva.
- Il nuovo membro vede tutto lo storico. Con uno storico parziale i saldi, calcolati da tutte le voci, sarebbero sbagliati.
- L’invito si condivide solo da chi ospita, che approva sempre. Scade dopo 7 giorni, si può rigenerare o sospendere.
- Google resta obbligatorio per i gruppi sincronizzati: verifica l’identità, permette di rientrare da un altro dispositivo e regge il cambio di proprietario. Chi partecipa può restare in Standard.

## Compatibilità

I link per persona della prima versione, usati solo nelle prove, si leggono ancora per non perdere i gruppi già collegati, ma non possono chiedere accesso. I link di recupero con la persona restano per il cambio di proprietario.

## Da fare

- Pubblicare le Rules del 2 gennaio 2027 in ogni altro progetto che ospita (su `nummo-6b6e2` sono online, `4340928`). Permettono a chi ospita di cambiare il nome del gruppo (senza, “Elimina” funziona e il nuovo nome viene rifiutato). Comprendono quelle del 1° gennaio: esercente e spese divise tra 10 persone, prima rifiutate per il limite di 1000 espressioni (`share`, `active` e le voci con `let` in `rooms`).
- iPhone con Nummo nella schermata Home (segnalazione del 31 dicembre): l’accesso restava in attesa senza fine. Correzione con reindirizzamento online (`7fde759`), con l’[URI OAuth](firebase-personale.md) aggiunto. Provata solo in Chromium con gli emulatori, resta la prova su un iPhone.
- Nome, avatar e foto Google: da riprovare con account reali e due dispositivi.
- Avviso a chi ospita quando arriva una richiesta: dentro l’app è online, da provare con account reali. La notifica ad app chiusa è in [TODO](../TODO.md).
- Ingresso con due account Google reali provato dall’utente in Hybrid. Apertura degli inviti nell’app provata su emulatore Android. Prova online riuscita. Restano il QR letto da un telefono e Android fisico.
- Sul telefono con la 1.0.23 verificare che Android [associ il sito all’app](android-rilascio.md#inviti-aperti-dallapp). Le Rules vanno aggiornate in ogni altro progetto che ospita.
