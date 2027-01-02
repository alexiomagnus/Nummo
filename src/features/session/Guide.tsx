import { useI18n } from '../../i18n/I18nProvider';
import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { BackHeader } from '../../components/BackHeader';
import { glassSurface } from '../../theme/theme';
import { radius, spacing } from '../../theme/tokens';

// Public introduction, shown on the mode choice and sign-in screens. Static text only: no data access and no
// dependency on the session. Every statement below describes something the app does today. Wording rule: short,
// plain sentences an average user understands at once (no technical terms unless they are named in the interface).
export function Section({ title, children, style }: { title: string; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  return (
    <View role="region" aria-label={title} style={[styles.section, glassSurface(colors), style]}>
      <Text variant="titleMedium" style={[styles.heading, { color: colors.primary }]} accessibilityRole="header" aria-level={2}>{title}</Text>
      {children}
    </View>
  );
}

// `fill`: inside the app (the "Info" page) the text takes the whole width of the panel; alone, on the first screens, it stays a column.
export function Guide({ onBack, fill = false }: { onBack: () => void; fill?: boolean }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const muted = { color: colors.onSurfaceVariant };
  const p = (text: string) => <Text variant="bodyLarge" style={styles.paragraph}>{text}</Text>;
  // A short bold title with its explanation under it (4 December, on request: one long paragraph per function was hard to scan).
  const item = (lead: string, text: string) => (
    <View style={styles.item}>
      <Text variant="titleSmall" style={styles.lead}>{t(lead)}</Text>
      <Text variant="bodyMedium" style={[styles.paragraph, muted]}>{t(text)}</Text>
    </View>
  );
  return (
    <View role="article" aria-label={t("Cos'è Nummo e come funziona")} style={[styles.wrap, fill && styles.fill]}>
      <BackHeader title={t("Cos'è Nummo")} onBack={onBack} />
      <View style={styles.content}>
        <View style={styles.intro}>
          <Text variant="bodyLarge" style={[styles.paragraph, muted]}>
            {t("Nummo è un'app per registrare le spese di ogni giorno e capire dove vanno i tuoi soldi. Funziona nel browser, da computer e da telefono, anche senza account.")}</Text>
        </View>

        <Section title={t("Le funzioni principali")}>
          {item("Spese e categorie", "Inserisci importo, descrizione e categoria: senza data vale oggi. Quando scrivi la virgola, Nummo aggiunge i decimali. Mentre scrivi la descrizione, propone quelle che hai già usato. Se chiudi l’app prima di salvare, ritrovi la bozza. Crei le categorie, con le loro icone, da Categorie & templates.")}
          {item("Valuta", "Al primo avvio scegli la valuta che usi ogni giorno. Vale per tutto l’archivio, backup compreso, e puoi cambiarla dalle Impostazioni finché non registri un importo. Dopo, Cambia valuta scarica un backup e riparte da zero: gli importi non si convertono.")}
          {item("Viaggi", "Dal menu, in Viaggi, crei un viaggio: se vuoi gli dai un nome, poi scegli il Paese. La valuta arriva da sola e puoi cambiarla. Imposti le date, anche senza una fine. Mentre sei via, Nuova spesa lo sceglie da sola finché non finisce; se preferisci sceglierlo tu, spegni Viaggio in corso già scelto nelle Impostazioni. Scrivi quanto paghi sul posto e Nummo mostra quanto vale nella tua valuta. Il cambio si aggiorna da solo, a meno che tu lo scriva a mano. Tocca il cambio per correggerlo. Se paghi nella tua valuta, togli il viaggio, salva e poi sceglilo modificando la spesa. Ogni spesa conserva il suo cambio. Nel viaggio ritrovi spese, totale nelle due valute e grafico, dove tocchi una categoria per vederne le transazioni; in Uscite, Analisi e Fondi contano come le altre. Quando è finito, lo archivi.")}
          {item("Esercenti", "Se vuoi, indica dove hai speso: Nummo propone i negozi più usati e riconosce lo stesso nome scritto in modi diversi. Dalla pagina Esercenti li crei, correggi, unisci o elimini.")}
          {item("Scansione acquisti", "In Scansioni & AI attiva l’AI e scegli servizio, chiave e modello. In Nuova spesa tocca AI, poi l’icona della scansione, e carica una foto, uno screenshot o un PDF di un acquisto. Con Groq usa uno screenshot per i PDF. I campi si compilano da soli: verifica la data e il totale nella tua valuta, poi registra. In Scansioni & AI ritrovi i prodotti dopo il salvataggio. Eliminando una scansione elimini anche la sua spesa.")}
          {item("Inserimento rapido", "Attiva l’AI in Scansioni & AI. In Nuova spesa tocca AI e scrivi fino a 30 voci, o usa il microfono dove disponibile. Controlla il testo prima di inviarlo. Premi Compila e controlla i campi. Per correggere tocca un campo, anche il viaggio (con più voci, prima la voce), oppure cambia il testo e premi Ricompila: le tue modifiche a mano restano. Per dividere in quote uguali scegli un gruppo e chi ha pagato. Controlla frequenze e importi e registra tutto insieme. In Avanzata serve la connessione. Un testo lasciato a metà con le sue voci si riapre dove eri rimasto. Con Storico, in alto, ritrovi le bozze e i testi registrati.")}
          {item("Template e link", "I Template, che crei in Categorie & templates, sono spese già pronte da richiamare in Nuova spesa. Un link come …/#nuova?importo=12,50&descrizione=Bar apre Nuova spesa già compilata, utile nelle automazioni del telefono: controlli e premi Salva. I Template si disattivano in Impostazioni → Funzionalità.")}
          {item("Liste della spesa", "Scegli Lista rapida per inserire il totale a mano, oppure Lista dettagliata per sommare i prezzi dei prodotti mentre fai la spesa. Scegli una categoria per la lista. Il fondo è facoltativo. Nelle liste dettagliate puoi modificare il prezzo direttamente nella riga del prodotto. Tocca un prodotto per spuntarlo, la matita per modificarlo o il cestino per eliminarlo. Con almeno 6 prodotti puoi cercarli per nome. Il totale è in alto e resta visibile mentre scorri. Tocca + Prodotto per aggiungerne altri. Modifica, duplica o elimina la lista dal menu in alto. Spunta i prodotti e tocca Registra spesa per creare una spesa e archiviare la lista. I prodotti non acquistati entrano nella spesa o passano a una nuova lista. Il tipo predefinito si sceglie in Impostazioni → Liste.")}
          {item("Abbonamenti", "Pagamenti settimanali, mensili o annuali, con prove gratuite e prezzi promozionali. Se annulli in ritardo, scegli da quale data vale. Per riattivare, scegli il giorno del primo pagamento oppure Come prima. Dallo Storico dei pagamenti elimini un singolo pagamento; gli abbonamenti annullati restano nella sezione Annullati. Se non ti servono, li spegni dalle Impostazioni.")}
          {item("Preferenze", "Scegli le categorie preferite per Nuova spesa e per le nuove liste. Il fondo preferito vale per entrambe. In Avanzata le preferenze si sincronizzano nel tuo progetto Firebase. In Standard restano sul dispositivo.")}
          {item("Uscite", "Le frecce sopra la ricerca cambiano mese. In Spese trovi tutto quello che hai speso, anche i pagamenti degli abbonamenti, come in Analisi. La ricerca trova nome ed esercente. In Spese guarda il mese mostrato: per cercare in una settimana o in un anno, cambia Periodo nei Filtri. Il pulsante Filtri accanto alla ricerca apre le altre scelte. Il dettaglio del mese in Abbonamenti distingue i pagamenti effettuati dai prossimi rinnovi. Finché il mese in corso non ha spese, in Spese trovi solo le barre degli ultimi mesi: toccane una per aprire quel mese, con frecce, ricerca e Filtri.")}
          {item("Spese condivise", "In Uscite → Condivise puoi dividere le spese per nome o creare un gruppo sincronizzato in Avanzata: in Nuovo gruppo scegli Sincronizzato. L’etichetta Sincronizzato lo distingue nell’elenco. Da Partecipanti invita gli altri con un link o un codice QR, valido 7 giorni. Si entra da entrambe le modalità con Google e chi ospita approva ogni richiesta: il numero di quelle in attesa compare accanto a Condivise. I nuovi membri vedono anche le spese già registrate. Il gruppo vede il nome e l’immagine del tuo profilo e li aggiorna se li cambi. Le spese si scrivono in Nuova spesa: tocca Dividi e scegli il gruppo. Tieni premuto Dividi per scegliere chi ha pagato e le quote. Per cambiare nome a un gruppo o eliminarlo, aprilo e tocca Modifica. Parte in quote uguali, pagata da te: tocca una persona per dire che ha pagato, togli la spunta per escluderla, trascina i pallini dell’anello o scrivi le quote per cambiarle. Un gruppo sincronizzato riceve i nomi della categoria e dell’esercente; il fondo lo vedi solo tu. Apri la voce per cambiare categoria e fondo personali. Ripristina Nummo conserva lo storico del gruppo e conta solo le nuove registrazioni nei tuoi totali.")}
          {item("Trasferire un gruppo", "Da Partecipanti puoi proporre il trasferimento a un membro in Avanzata con la stessa valuta. In Accesso il destinatario può accettare, rifiutare o riprendere la copia. Gli altri membri continuano con lo stesso account Google e possono chiedere al nuovo proprietario un link di recupero. Per uscire usa Disconnetti gli account invitati.")}
          {item("Fondi e budget (facoltativi)", "Raggruppa le spese per obiettivo, per esempio Casa o Vacanze, e imposta un tetto mensile. In Nuovo fondo scegli Solo spese per vedere quanto spendi nel mese e in totale, oppure Con saldo per vedere quanto ti resta. La pagina Fondi mostra il saldo dei fondi che contengono denaro e quanto hai usato del limite tra spese e trasferimenti inviati, senza mai bloccarti; aprendo un fondo vedi le uscite del mese, trasferimenti compresi, i mesi passati e le previsioni. Tocca le uscite per dividerle in spese e trasferimenti, oppure Tutte le transazioni per l’elenco completo, dove cerchi una voce e la tocchi per vederla, modificarla o eliminarla. Se elimini un fondo, le sue spese restano senza fondo e da Fondi le assegni tutte insieme a un altro; le entrate aggiunte a mano si eliminano con il fondo. Uscite e Analisi si filtrano per fondo.")}
          {item("Analisi", "Vedi dove vanno i soldi per settimana, mese o anno, con grafici a ciambella, barre o blocchi, l’andamento giornaliero e i filtri. Le frecce scorrono i periodi passati. In Ciambella e Blocchi, tocca Altre categorie per vedere le categorie raggruppate. Apri le transazioni di una categoria per cercarne una e toccala per modificarla o eliminarla. Finché il mese in corso non ha spese, trovi il totale dell’ultimo mese con spese.")}
          {item("Blocco con impronta o viso", "Dalle Impostazioni, Nummo può chiedere impronta, viso o PIN del telefono all’apertura e al rientro dopo il tempo scelto. Nasconde i dati a chi prende in mano il dispositivo.")}
          {item("Su misura", "Nelle Impostazioni scegli la pagina iniziale (di base Nuova spesa), l’animazione dello sfondo e, nei layout più stretti, la barra laterale trascinabile per lo scorrimento rapido.")}
        </Section>

        <Section title={t("Dove sono i tuoi dati (Privacy e Backup)")}>
          {item("Standard: subito, senza account", "L’archivio risiede nel browser di questo dispositivo. Dopo la prima apertura Nummo si avvia anche senza connessione. Le funzioni facoltative indicano quali dati inviano. Scarica spesso un backup JSON per ripristinare l’intero archivio se cambi telefono o cancelli i dati di navigazione. Per ricominciare da zero, in Archiviazione e backup trovi Ripristina Nummo. Usa il CSV per consultare le transazioni in un foglio di calcolo o per importare spese singole.")}
          {item("Avanzata: su più dispositivi", "Colleghi un tuo progetto Firebase (Google) dal browser o dall’app Android aggiornata seguendo i passaggi di Nummo. Entra solo il tuo account e i dati si sincronizzano, sotto il tuo controllo. Anche qui Ripristina Nummo cancella l’archivio, dopo un backup, e lascia il progetto.")}
          <Text variant="bodyMedium" style={muted}>{t("Chi ha il file JSON può leggere anche i prodotti degli scontrini collegati alle spese. In Avanzata, per sostituire tutti i dati scarica una copia di recupero JSON e seleziona il file salvato per verificarlo.")}</Text>
          <Text variant="bodyMedium" style={muted}>{t("Le due modalità hanno archivi separati: cambiare modalità non sposta né cancella nulla. In Avanzata, da Archiviazione e backup copi i dati da una modalità all’altra, senza perdere quelli già presenti.")}</Text>
        </Section>

        <Section title={t("Avvisi e promemoria")}>
          {p(t("Dalla pagina Notifiche ricevi un riepilogo periodico delle spese, un avviso il giorno prima del rinnovo di un abbonamento, uno quando superi il budget mensile di un fondo e, in Standard, un promemoria di backup quando i dati cambiano. Arrivano anche ad app chiusa. Le attivi e le spegni anche dalle Impostazioni, dove puoi rivedere il tour iniziale."))}
        </Section>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', maxWidth: 640, alignSelf: 'center', gap: spacing.xl },
  fill: { maxWidth: '100%' },
  content: { gap: spacing.lg },
  intro: { gap: spacing.sm, paddingHorizontal: spacing.sm },
  // The glass card of the app's groups: one for each part of the guide.
  section: { gap: spacing.md, borderRadius: radius.group, padding: spacing.lg },
  item: { gap: 2 },
  heading: { fontWeight: '700' },
  paragraph: { lineHeight: 24 },
  lead: { fontWeight: '700' },
});
