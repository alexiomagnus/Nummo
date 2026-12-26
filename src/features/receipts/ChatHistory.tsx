import { useMemo, useRef, useState, type ComponentRef } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { HelperText, Portal, Text, useTheme } from 'react-native-paper';
import { AppDialog as Dialog } from '../../components/AppDialog';
import { ActionRow, DeleteBox, ListGroup, PlainRow, ToggleRow } from '../../components/ActionList';
import { DeleteDialog } from '../../components/DeleteAction';
import { EmptyNote } from '../../components/EmptyNote';
import { AnchoredMenu, BottomSheet, type MenuAnchor } from '../../components/Overlay';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { SearchField } from '../../components/TextField';
import { aiChatDay, aiChatTotal, chatPolicy, searchAiChats, type AiChat } from '../../domain/aiChat';
import type { Category } from '../../domain/category';
import { parseAmountMinor } from '../../domain/expense';
import { clipToLength, searchPolicy, todayInRome } from '../../domain/policy';
import { recurrenceLabels } from '../../domain/recurrence';
import { useI18n } from '../../i18n/I18nProvider';
import type { DataStore } from '../../services/dataStore';
import { glassSurface } from '../../theme/theme';
import { layout, radius, spacing } from '../../theme/tokens';
import { useSizeClass } from '../../theme/useSizeClass';
import { useDayName } from '../history/useDayName';
import { useReceiptAi } from './aiSettings';
import { useChats, type Chats } from './useChats';

// The expenses a registered chat became: whether one still exists, and its editor.
export type SavedEntries = Readonly<{ has: (id: string) => boolean; open: (id: string) => void }>;

// A chat is called by what it holds.
function useChatTitle() {
  const { t } = useI18n();
  return (chat: AiChat) => chat.rows.slice(0, 3).map((row) => row.description || t("Senza descrizione")).join(', ') + (chat.rows.length > 3 ? '…' : '');
}

function DeleteAll({ visible, chats, onRemove, onDismiss }: { visible: boolean; chats: readonly AiChat[]; onRemove: (ids: string[]) => void; onDismiss: () => void }) {
  const { t } = useI18n();
  return <DeleteDialog visible={visible} name={t("Storico dell’AI")} title={t("Eliminare tutto lo storico?")}
    description={t("Si eliminano anche le bozze non registrate. Le spese già registrate restano.")}
    onDismiss={onDismiss} onConfirm={() => { onRemove(chats.map((chat) => chat.id)); return true; }} />;
}

// Deleting one chat, from the chat itself (QuickEntry).
export function DeleteChat({ chat, onRemove, onDismiss }: { chat: AiChat | null; onRemove: (ids: string[]) => void; onDismiss: () => void }) {
  const { t } = useI18n();
  const titleOf = useChatTitle();
  return <DeleteDialog visible={chat !== null} name={chat ? titleOf(chat) : ''} title={t("Eliminare testo e voci?")}
    description={chat?.registered ? t("Le spese registrate restano.") : t("Le voci di questa bozza non sono state registrate e andranno perse.")}
    onDismiss={onDismiss} onConfirm={() => { if (chat) onRemove([chat.id]); return true; }} />;
}

// The menu of the page, for what is rarely needed: beside its button from medium, a sheet on phones.
function HistoryMenu({ onClear }: { onClear: () => void }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const compact = useSizeClass() === 'compact';
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<MenuAnchor>({ x: 0, y: 0, width: 0, height: 0 });
  const button = useRef<ComponentRef<typeof View>>(null);
  const close = () => setOpen(false);
  const item = <StateLayerPressable layerColor={colors.error} accessibilityRole="menuitem" accessibilityLabel={t("Elimina tutto lo storico")} onPress={() => { close(); onClear(); }} style={styles.item}>
    <SvgIcon shape={iconShapes.trash} size={22} color={colors.error} />
    <Text variant="bodyLarge" style={{ color: colors.error }}>{t("Elimina tutto lo storico")}</Text>
  </StateLayerPressable>;
  return <>
    <View ref={button}>
      <StateLayerPressable layerColor={colors.onSurfaceVariant} radius={radius.pill} accessibilityRole="button" accessibilityLabel={t("Altre azioni")} aria-haspopup="menu" aria-expanded={open}
        onPress={() => button.current?.measureInWindow((x, y, width, height) => { setAnchor({ x, y, width, height }); setOpen(true); })} style={styles.more}>
        <SvgIcon shape={iconShapes.more} size={24} color={colors.onSurfaceVariant} />
      </StateLayerPressable>
    </View>
    {compact ? <BottomSheet visible={open} onDismiss={close} title={t("Storico dell’AI")}>{item}</BottomSheet>
      : <AnchoredMenu visible={open} onDismiss={close} anchor={anchor} align="end" label={t("Altre azioni")} contentStyle={styles.menu}>{item}</AnchoredMenu>}
  </>;
}

// "Storico" of the chat: a timeline of the saved chats by day of their last change, with a search (26 December, on request, chosen among six
// drawings). A draft opens to be continued, a registered one to be read; each is deleted from the chat itself.
export function ChatHistory({ remote, onOpen, onRemove, onClose }: { remote: Chats; onOpen: (chat: AiChat) => void; onRemove: (ids: string[]) => void; onClose: () => void }) {
  const { t, formatAmount } = useI18n();
  const { colors } = useTheme();
  const wide = useSizeClass() !== 'compact';
  const dayName = useDayName(todayInRome());
  const titleOf = useChatTitle();
  const [clearing, setClearing] = useState(false);
  const [query, setQuery] = useState('');
  const chats = useMemo(() => searchAiChats(remote.chats, query), [remote.chats, query]);
  return <Portal><Dialog visible onDismiss={onClose} headerActions={remote.chats.length > 0 ? <HistoryMenu onClear={() => setClearing(true)} /> : undefined}>
    <Dialog.Title>{t("Storico dell’AI")}</Dialog.Title>
    <Dialog.ScrollArea style={styles.area}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content} {...{ dataSet: { screenScroll: 'true' } }}>
        {remote.error && <HelperText type="error" accessibilityRole="alert">{t(remote.error)}</HelperText>}
        {remote.ready && !remote.chats.length && <EmptyNote icon={iconShapes.clock} title={t("Storico vuoto")} text={t("I testi con almeno una voce compaiono qui.")} />}
        {remote.chats.length > 0 && <SearchField label={t("Cerca nello storico")} value={query} onChange={(value) => setQuery(clipToLength(value, searchPolicy.maxQueryLength))} />}
        {remote.chats.length > 0 && !chats.length && <EmptyNote icon={iconShapes.search} title={t("Nessun risultato.")} />}
        {chats.length > 0 && <View role="list">
          {chats.map((chat, index) => {
            const title = titleOf(chat);
            const day = aiChatDay(chat);
            const first = index === 0 || aiChatDay(chats[index - 1]!) !== day;
            const last = index === chats.length - 1;
            const total = aiChatTotal(chat.rows);
            const amount = total === null ? '' : formatAmount(total);
            const written = chat.messages[0];
            const dayText = <Text variant="bodyMedium" style={[wide ? styles.day : styles.dayAbove, { color: colors.onSurfaceVariant }]}>{first ? dayName(day) : ''}</Text>;
            // The dot is level with the title; on phones the day stands above the card and pushes it down.
            const top = dotTop + (!wide && first ? dayHeight : 0);
            return <View key={chat.id} role="listitem" style={styles.stop}>
              {wide && dayText}
              <View aria-hidden style={styles.rail}>
                <View style={[styles.line, { backgroundColor: colors.outlineVariant, top: index === 0 ? top : 0 }, last ? { height: index === 0 ? 0 : top } : { bottom: 0 }]} />
                <View style={[styles.dot, { top, backgroundColor: chat.registered ? colors.primary : colors.tertiary }]} />
              </View>
              <View style={styles.body}>
                {!wide && first && dayText}
                <StateLayerPressable layerColor={colors.onSurface} radius={radius.group} accessibilityRole="button" onPress={() => onOpen(chat)}
                  accessibilityLabel={[!chat.registered && t("Bozza"), title, amount, dayName(day)].filter(Boolean).join(', ')} style={[styles.card, glassSurface(colors)]}>
                  <View style={styles.head}>
                    <Text variant="titleMedium" numberOfLines={2} style={styles.title}>{title}</Text>
                    {!chat.registered && <View style={[styles.draft, { backgroundColor: colors.tertiaryContainer }]}><Text variant="labelMedium" style={{ color: colors.onTertiaryContainer }}>{t("Bozza")}</Text></View>}
                    <Text variant="titleMedium" style={[styles.amount, { color: colors.primary }]}>{amount}</Text>
                  </View>
                  {!!written && <Text variant="bodyMedium" numberOfLines={2} style={{ color: colors.onSurfaceVariant }}>{`“${written}”`}</Text>}
                </StateLayerPressable>
              </View>
            </View>;
          })}
        </View>}
        {chats.length > 0 && !query && <Text variant="bodySmall" style={[wide ? styles.noteWide : styles.note, { color: colors.onSurfaceVariant }]}>{t("Restano gli ultimi {p0} testi registrati e tutte le bozze.", { p0: chatPolicy.maxRegistered })}</Text>}
      </ScrollView>
    </Dialog.ScrollArea>
    <DeleteAll visible={clearing} chats={remote.chats} onRemove={onRemove} onDismiss={() => setClearing(false)} />
  </Dialog></Portal>;
}

// The entries of a registered chat, as they were registered: a tap opens the expense, which may have changed since.
export function RegisteredEntries({ chat, categories, saved }: { chat: AiChat; categories: readonly Category[]; saved: SavedEntries }) {
  const { t, formatAmount, formatDate } = useI18n();
  return <ListGroup icon={iconShapes.checkCircle} label={t("Voci registrate ({p0})", { p0: chat.rows.length })}>
    {chat.rows.map((row) => {
      const amount = parseAmountMinor(row.amount);
      const title = row.description || t("Senza descrizione");
      const value = amount === null ? '' : formatAmount(amount);
      if (!saved.has(row.id)) return <PlainRow key={row.id} icon={iconShapes.receipt} tone="secondary" title={title} subtitle={t("La spesa non esiste più")} trailing={<Text variant="bodyLarge">{value}</Text>} />;
      const subtitle = [row.repeat && row.recurrence && t(recurrenceLabels[row.recurrence]), row.date && formatDate(row.date), categories.find((c) => c.id === row.categoryId)?.label].filter(Boolean).join(' · ');
      return <ActionRow key={row.id} icon={iconShapes.receipt} title={title} subtitle={subtitle} value={value} label={t("Apri {p0}, {p1}", { p0: title, p1: value })} onPress={() => saved.open(row.id)} />;
    })}
  </ListGroup>;
}

// Last group of the AI settings (ReceiptAiCard), opened with them: whether the chats are kept, and their deletion, also with the AI switched off.
export function ChatSettings({ backend }: { backend: DataStore }) {
  const { t } = useI18n();
  const ai = useReceiptAi();
  const remote = useChats(backend);
  const [clearing, setClearing] = useState(false);
  if (!ai.settings.enabled && !remote.chats.length) return null;
  return <ListGroup icon={iconShapes.clock} label={t("Storico dell’AI")}>
    <DeleteBox label={t("Elimina tutto lo storico")} onDelete={remote.chats.length ? () => setClearing(true) : undefined}>
      <ToggleRow icon={iconShapes.clock} title={t("Salva lo storico")}
        subtitle={backend.kind === 'local' ? t("Testi e voci restano su questo dispositivo.") : t("Testi e voci si salvano nel tuo Firebase.")}
        value={ai.settings.keepChats} onChange={(keepChats) => ai.change({ keepChats })} />
    </DeleteBox>
    {remote.error && <HelperText type="error" accessibilityRole="alert">{t(remote.error)}</HelperText>}
    <DeleteAll visible={clearing} chats={remote.chats} onRemove={remote.remove} onDismiss={() => setClearing(false)} />
  </ListGroup>;
}

// Of the timeline: the dot beside the title, the column of the days, the day above a card on phones.
const dotTop = 21;
const dotSize = 12;
const dayWidth = 96;
const dayHeight = 28;
const railWidth = 24;

const styles = StyleSheet.create({
  area: { paddingHorizontal: 0, marginBottom: 0, minHeight: 0 },
  content: { width: '100%', maxWidth: 760, alignSelf: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: spacing.lg },
  stop: { flexDirection: 'row' },
  day: { width: dayWidth, paddingTop: dotTop + dotSize / 2 - 10, textAlign: 'right' },
  dayAbove: { height: dayHeight },
  rail: { width: railWidth, marginLeft: spacing.xs },
  line: { position: 'absolute', left: railWidth / 2 - 1, width: 2 },
  dot: { position: 'absolute', left: (railWidth - dotSize) / 2, width: dotSize, height: dotSize, borderRadius: radius.pill },
  body: { flex: 1, minWidth: 0, marginLeft: spacing.sm, paddingBottom: spacing.md },
  card: { borderRadius: radius.group, paddingVertical: spacing.lg - 1, paddingHorizontal: spacing.lg, gap: spacing.xs },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  title: { flex: 1, minWidth: 0, fontWeight: '600' },
  amount: { fontWeight: '600', fontVariant: ['tabular-nums'] },
  draft: { borderRadius: radius.tile, paddingHorizontal: spacing.sm + 2, paddingVertical: 3 },
  note: { marginLeft: railWidth + spacing.md },
  noteWide: { marginLeft: dayWidth + railWidth + spacing.md },
  more: { width: layout.minTouch, height: layout.minTouch, alignItems: 'center', justifyContent: 'center' },
  menu: { borderRadius: radius.card },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: layout.minTouch, paddingHorizontal: spacing.lg },
});
