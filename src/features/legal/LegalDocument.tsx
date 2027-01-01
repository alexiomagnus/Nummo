import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { BackHeader } from '../../components/BackHeader';
import { useI18n } from '../../i18n/I18nProvider';
import { spacing } from '../../theme/tokens';
import { Section } from '../session/Guide';

// "Termini di utilizzo" and "Informativa sulla privacy" (29 November 2026, on request): public pages, like the guide, opened
// from the mode choice (`#termini`, `#privacy`) and from Info. Static text only. Every statement describes what the app
// and the published site do today: update the text and `legalUpdated` when a feature that touches data changes
// (storage, sign-in, notifications, receipt AI, Android updates, Hosting).
export type LegalKind = 'terms' | 'privacy';
export const legalUpdated = '2027-01-01'; // The category and merchant names sent to a synced group.

// `**…**` in a text is bold, in both languages.
type Block = Readonly<{ title: string; text: string }>;

const terms: readonly Block[] = [
  { title: 'Il servizio', text: "Nummo è un'app gratuita per registrare e analizzare le spese personali, offerta come progetto personale. Non ci sono abbonamenti, pubblicità o acquisti." },
  { title: 'Software libero', text: "Il codice è pubblicato su GitHub con licenza GNU AGPL-3.0: puoi studiarlo, modificarlo e ridistribuirlo alle condizioni della licenza. Chi offre una versione modificata come sito deve renderne disponibile il codice ai propri utenti." },
  { title: 'I tuoi dati', text: "L’archivio personale Standard resta sul dispositivo. Scarica regolarmente un backup. In Avanzata gestisci il tuo Firebase e i relativi costi: conserva anche nome e immagine del profilo. I gruppi sincronizzati dipendono dal progetto Firebase di chi li ospita. Il proprietario può revocare l’accesso." },
  { title: 'Servizi di terze parti', text: "Le funzioni facoltative usano servizi esterni con i loro termini. Scegli tu il servizio AI per scansione e inserimento rapido, con la tua chiave ed eventuali costi a tuo carico. Avanzata usa Firebase e l’accesso con Google. I cambi dei viaggi arrivano da Frankfurter e sono indicativi: la banca può applicarne altri. Le notifiche web usano il servizio push del browser." },
  { title: 'Nessuna consulenza', text: "Nummo esegue calcoli sui dati che inserisci. Non è consulenza finanziaria, fiscale o legale: verifica gli importi importanti." },
  { title: 'Uso corretto', text: "Non usare Nummo per attività illecite e non sovraccaricare o aggirare i servizi che usa, come il servizio di notifiche." },
  { title: 'Nessuna garanzia', text: "Nummo è fornito così com'è, senza garanzie di funzionamento, disponibilità o assenza di errori. Nei limiti consentiti dalla legge, l'autore non risponde di perdite di dati o di altri danni derivanti dall'uso. Restano salvi i diritti che la legge riconosce ai consumatori." },
  { title: 'Modifiche', text: "Questi termini cambiano quando cambia l'app: la data in cima indica l'ultima versione e lo storico è nel repository su GitHub. Il sito o singole funzioni possono essere sospesi in qualsiasi momento." },
  { title: 'Contatti', text: "Per domande e segnalazioni: profilo GitHub dello sviluppatore oppure una segnalazione (issue) nel repository Nummo." },
];

const privacy: readonly Block[] = [
  { title: 'Gestione del progetto e contatti', text: "Nummo è un progetto indipendente. Lo sviluppatore, gestore del sito e titolare dei dati qui descritti, non ha accesso ai tuoi dati finanziari. Per qualsiasi questione relativa alla privacy, è possibile contattarlo su GitHub." },
  { title: 'Modalità Standard', text: "L’archivio Standard risiede nel browser. Per cancellarlo usa Ripristina Nummo in Archiviazione e backup, elimina i dati del sito dal browser o disinstalla l’app. Le funzioni facoltative possono inviare i dati descritti nelle sezioni seguenti. In entrambe le modalità la bozza di una nuova spesa resta su questo dispositivo finché la salvi o la svuoti; in Avanzata si cancella anche quando esci dall’account. Anche il nome che scegli in Impostazioni resta su questo dispositivo, tranne quando crei un gruppo sincronizzato o chiedi di entrarci: in quel caso lo vedono i suoi membri." },
  { title: 'Modalità Avanzata', text: "I dati sono salvati nel progetto Firebase (Google) che colleghi: lo controlli tu e Google lo tratta secondo i propri termini. L'accesso usa il tuo account Google. Nell’app Android il client OAuth di Nummo autorizzato nel progetto personale ottiene il token Google sul dispositivo, che viene usato per accedere al Firebase scelto. Le categorie e i fondi preferiti vengono salvati nello stesso progetto per sincronizzarli tra dispositivi. Il sito non ha un proprio progetto Firebase per i dati. In passato lo aveva: se vi hai effettuato l'accesso, il tuo account (email, nome e identificativo) può essere ancora registrato nel progetto del gestore e puoi chiederne la cancellazione." },
  { title: 'Liste della spesa', text: "I prezzi che inserisci nelle liste sono salvati insieme ai prodotti nell’archivio scelto e inclusi nei backup JSON." },
  { title: 'Spese condivise', text: "I gruppi personali rientrano nel backup JSON. Se autorizzi l’AI puoi inviare i nomi dei gruppi personali. Nei gruppi sincronizzati il progetto Firebase di chi ospita conserva email, identificativo Google, UID Firebase, nome e immagine del tuo profilo (la foto di Google se in Avanzata non ne scegli un’altra), disponibilità a ospitare in Avanzata, richieste e movimenti. I membri, anche quelli entrati dopo, vedono nomi, immagini, spese, descrizioni, esercenti, quote, rimborsi e i nomi delle categorie che scegli di suggerire o che usi con Dividi in Nuova spesa. Con il trasferimento il nuovo proprietario riceve lo storico e le identità dei membri autorizzati. Possono restare copie nei due progetti, anche se la copia si interrompe. L’accesso Google resta sul dispositivo fino alla disconnessione o alla scadenza. Link e movimenti personali con categorie e fondi restano sul dispositivo anche dopo la revoca. Il backup JSON esclude i gruppi sincronizzati e queste copie. Cancella i dati del sito per rimuovere le copie locali." },
  { title: 'Viaggi e cambi', text: "I viaggi, con destinazione, date, valuta e cambio, sono salvati nell’archivio scelto e inclusi nei backup JSON. Quando scegli la valuta di un viaggio, tocchi Aggiorna o apri Nuova spesa con un viaggio in un’altra valuta, Nummo chiede il cambio a Frankfurter (frankfurter.dev), un servizio pubblico. Invia solo i codici delle due valute: mai importi, date o destinazione. Frankfurter, che usa Cloudflare, riceve i dati tecnici della connessione, come l’indirizzo IP. Con un cambio scritto a mano, Nuova spesa non lo chiede. L’ultimo cambio ricevuto resta su questo dispositivo." },
  { title: 'Il sito', text: "Il sito è ospitato su Firebase Hosting (Google), che come ogni server tratta i dati tecnici della connessione, come l'indirizzo IP, per consegnare le pagine. Caratteri e immagini arrivano dallo stesso sito: nessuna richiesta a Google Fonts." },
  { title: 'Notifiche (facoltative)', text: "Se le attivi, il servizio di notifiche di Nummo (su Cloudflare) conserva l'indirizzo di consegna del browser, la lingua e gli orari dei promemoria. Per l'avviso sul budget conserva anche il mese e quanti fondi lo superano. Mai importi, nomi o descrizioni. L'indirizzo IP serve solo a limitare gli abusi e non viene salvato. Quando disattivi le notifiche o tutti gli avvisi, Nummo chiede al servizio di cancellare i dati. Se la richiesta non arriva, ad esempio senza rete, i dati possono restare fino alla rimozione dell’iscrizione scaduta o alla pulizia automatica dopo 120 giorni senza contatti. La consegna passa dal servizio push del browser (Google, Mozilla, Apple o Microsoft)." },
  { title: 'AI per gli acquisti (facoltativa)', text: "Il servizio scelto (Google Gemini, OpenAI, Anthropic o Groq) riceve la chiave API quando apri la configurazione per elencare i modelli. Autorizzi separatamente foto e screenshot, PDF interi e il testo che scrivi per compilare le spese, con quello precedente se lo correggi. Sono inclusi i nomi delle categorie e, con il testo, di fondi e gruppi: puoi escluderli. Con Detta il browser o il servizio vocale del dispositivo può elaborare la voce online. Nell’app Android Nummo chiede il permesso del microfono e lo apre solo mentre detti o usi il visualizzatore di frequenze. Nella dettatura Nummo riceve il testo, senza conservare audio. Il visualizzatore di frequenze analizza il suono sul dispositivo, senza registrarlo né inviarlo. Il servizio applica le sue condizioni. In Scansioni & AI puoi revocare i consensi e rimuovere la chiave, conservata sul dispositivo solo se lo scegli. I backup JSON e le copie di recupero includono gli scontrini collegati alle spese, con esercente, data, totale, prodotti, sconti, servizio AI e data di registrazione. Chi ha il file può leggerli. Lo storico dei testi e delle proposte resta nell’archivio scelto, fuori dai backup. Puoi eliminarlo o non salvarlo. Nummo non lo invia al servizio AI. I file originali non vengono salvati." },
  { title: 'App Android', text: "L'app controlla al massimo una volta al giorno se su GitHub c'è un aggiornamento e lo scarica da lì solo quando lo confermi. GitHub riceve i dati tecnici della richiesta." },
  { title: 'Cosa non facciamo', text: "Nessuna pubblicità, nessuna statistica d'uso, nessun cookie di tracciamento, nessuna vendita o cessione di dati." },
  { title: 'I tuoi diritti', text: "Per i dati trattati dal gestore (account registrati in passato nel progetto del gestore, iscrizioni alle notifiche) puoi chiedere accesso, rettifica, cancellazione e gli altri diritti previsti dal GDPR, e puoi proporre reclamo al Garante per la protezione dei dati personali. I dati in Standard e nel tuo progetto Firebase li gestisci direttamente tu." },
  { title: 'Modifiche', text: "Questa informativa cambia quando cambiano le funzioni: la data in cima indica l'ultima versione." },
];

const documents = {
  terms: { title: 'Termini di utilizzo', intro: "Usando Nummo accetti questi termini. Se non li accetti, non usare l'app.", blocks: terms },
  privacy: { title: 'Informativa sulla privacy', intro: 'Nummo è progettato per raccogliere il meno possibile: le tue spese restano a te.', blocks: privacy },
} as const;

// `fill`: inside the app (the "Info" page) the text takes the whole width of the panel; alone, on the first screens, it stays a column.
export function LegalDocument({ kind, onBack, fill = false }: { kind: LegalKind; onBack: () => void; fill?: boolean }) {
  const { t, formatDate } = useI18n();
  const { colors } = useTheme();
  const doc = documents[kind];
  return (
    <View role="article" aria-label={t(doc.title)} style={[styles.wrap, fill && styles.fill]}>
      <BackHeader title={t(doc.title)} onBack={onBack} />
      <View style={styles.content}>
        <View style={styles.intro}>
          <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>
            {t("Ultimo aggiornamento: {p0}", { p0: formatDate(legalUpdated, { day: 'numeric', month: 'long', year: 'numeric' }) })}</Text>
          <Text variant="bodyLarge" style={[styles.paragraph, { color: colors.onSurfaceVariant }]}>{t(doc.intro)}</Text>
        </View>
        {doc.blocks.map((block) => (
          <Section key={block.title} title={t(block.title)}>
            <Text variant="bodyLarge" style={styles.paragraph}>{t(block.text).split('**').map((part, i) => i % 2 ? <Text key={i} variant="bodyLarge" style={styles.strong}>{part}</Text> : part)}</Text>
          </Section>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', maxWidth: 640, alignSelf: 'center', gap: spacing.xl },
  fill: { maxWidth: '100%' },
  content: { gap: spacing.lg },
  intro: { gap: spacing.sm, paddingHorizontal: spacing.sm },
  paragraph: { lineHeight: 24 },
  strong: { lineHeight: 24, fontWeight: '700' },
});
