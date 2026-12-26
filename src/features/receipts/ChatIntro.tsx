import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { ListGroup, PlainRow } from '../../components/ActionList';
import { ConfirmButton } from '../../components/Button';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { useI18n } from '../../i18n/I18nProvider';
import { glassSurface } from '../../theme/theme';
import { layout, radius, spacing } from '../../theme/tokens';
import { useShortWindow } from '../../theme/useSizeClass';

// Windows lower than this get a smaller heading, so the button stays in view on a laptop.
const roomyHeight = 800;

// Before the first chat (26 December, on request): what this AI does and what it does not, so nobody expects a general chatbot.
// `onStart` is given from medium up: four cards, two by two, with the button under them. On phones a list, the button at the foot of the screen.
export function ChatIntro({ pdf, onStart }: { pdf: boolean; onStart?: () => void }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const short = useShortWindow(roomyHeight) && onStart !== undefined;
  const circle = short ? 48 : 64;
  const items = [
    { icon: iconShapes.pencil, title: t("Scrivi o detta più voci insieme"), text: t("Spese, abbonamenti e spese condivise con i tuoi gruppi. Per esempio: “cena 25 €, benzina 40 € e palestra 30 € al mese”.") },
    { icon: iconShapes.camera, title: t("Scansiona un acquisto"), text: pdf ? t("Da una foto, uno screenshot o un PDF di scontrini, ricevute e conferme d’ordine.") : t("Da una foto o uno screenshot di scontrini, ricevute e conferme d’ordine.") },
    { icon: iconShapes.checkCircle, title: t("Controlla e conferma"), text: t("L’AI può sbagliare: nulla si registra senza la tua conferma.") },
    { icon: iconShapes.info, title: t("Cosa non fa"), text: t("Non risponde a domande generali e non modifica le spese già registrate."), quiet: true },
  ];
  return <View style={[styles.root, short && styles.rootShort]}>
    <View style={[styles.head, short && styles.headShort]}>
      <View aria-hidden style={[styles.icon, { width: circle, height: circle, backgroundColor: colors.secondaryContainer }]}><SvgIcon shape={iconShapes.sparkles} size={circle / 2} color={colors.onSecondaryContainer} /></View>
      <Text variant="headlineSmall" accessibilityRole="header" aria-level={1} style={styles.centred}>{t("L’AI per i tuoi acquisti")}</Text>
      <Text variant="bodyLarge" style={[styles.centred, { color: colors.onSurfaceVariant }]}>{t("Non è un chatbot generico: serve solo a inserire acquisti in Nummo.")}</Text>
    </View>
    {onStart ? <>
      <View role="list" style={styles.grid}>
        {items.map((item) => <View key={item.title} role="listitem" style={[styles.card, glassSurface(colors)]}>
          <SvgIcon shape={item.icon} size={24} color={item.quiet ? colors.secondary : colors.primary} />
          <View style={styles.text}>
            <Text variant="titleMedium">{item.title}</Text>
            <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{item.text}</Text>
          </View>
        </View>)}
      </View>
      <ConfirmButton style={styles.start} contentStyle={styles.startContent} onPress={onStart}>{t("Inizia")}</ConfirmButton>
    </> : <ListGroup>
      {items.map((item) => <PlainRow key={item.title} icon={item.icon} tone={item.quiet ? 'secondary' : 'primary'} title={item.title} subtitle={item.text} />)}
    </ListGroup>}
  </View>;
}

const styles = StyleSheet.create({
  root: { gap: spacing.xl, marginVertical: 'auto' },
  rootShort: { gap: spacing.lg },
  head: { alignItems: 'center', gap: spacing.md },
  headShort: { gap: spacing.sm },
  icon: { borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  centred: { textAlign: 'center' },
  grid: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: spacing.md } as object,
  card: { flexDirection: 'row', gap: spacing.md, padding: spacing.lg, borderRadius: radius.group },
  text: { flex: 1, minWidth: 0, gap: spacing.xs },
  start: { alignSelf: 'center', minWidth: 240, borderRadius: radius.pill },
  startContent: { minHeight: layout.controlHeight },
});
