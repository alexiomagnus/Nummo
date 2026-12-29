# Gruppi sincronizzati — stato al 29 dicembre 2026

Comportamento in [Regole funzionali](funzionalita.md#gruppi-sincronizzati), struttura in [Architettura](architecture.md). Online dal 29 dicembre su `nummo-6b6e2` (Hosting e Rules `64144a6`). L’APK che apre gli inviti non è ancora pubblicato.

## Decisioni dell’utente (28 dicembre)

- Si entra solo con link o QR comune, mai scrivendo nomi a mano. Per chi non ha un account ci sono i gruppi personali. Così non serve associare un account a un nome e nessuna quota passata entra nelle Uscite di chi arriva.
- Il nuovo membro vede tutto lo storico. Con uno storico parziale i saldi, calcolati da tutte le voci, sarebbero sbagliati.
- L’invito si condivide solo da chi ospita, che approva sempre. Scade dopo 7 giorni, si può rigenerare o sospendere.
- Google resta obbligatorio per i gruppi sincronizzati: verifica l’identità, permette di rientrare da un altro dispositivo e regge il cambio di proprietario. Chi partecipa può restare in Standard.

## Compatibilità

I link per persona della prima versione, usati solo nelle prove, si leggono ancora per non perdere i gruppi già collegati, ma non possono chiedere accesso. I link di recupero con la persona restano per il cambio di proprietario.

## Da fare

- Nome e avatar (29 dicembre) sono completi in locale: da pubblicare Rules e poi Hosting, da riprovare con account reali.
- Avviso a chi ospita quando arriva una richiesta: oggi il numero si vede aprendo il gruppo.
- Ingresso con due account Google reali provato dall’utente in Hybrid. Apertura degli inviti nell’app provata su emulatore Android. Prova online riuscita. Restano il QR letto da un telefono e Android fisico.
- APK 1.0.23 pronto, da pubblicare: il sito [mostra già l’impronta](android-rilascio.md#inviti-aperti-dallapp). Le Rules vanno aggiornate in ogni altro progetto che ospita.
