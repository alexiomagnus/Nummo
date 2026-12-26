import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { HelperText, Portal, Text, useTheme } from 'react-native-paper';
import { AppDialog as Dialog } from '../../components/AppDialog';
import { ActionRow, DeleteBox, ListGroup, PlainRow, ToggleRow } from '../../components/ActionList';
import { DangerButton } from '../../components/Button';
import { DeleteDialog } from '../../components/DeleteAction';
import { EmptyNote } from '../../components/EmptyNote';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { aiChatDay, aiChatTotal, chatPolicy, type AiChat } from '../../domain/aiChat';
import type { Category } from '../../domain/category';
import { parseAmountMinor } from '../../domain/expense';
import { todayInRome } from '../../domain/policy';
import { recurrenceLabels } from '../../domain/recurrence';
import { useI18n } from '../../i18n/I18nProvider';
import type { DataStore } from '../../services/dataStore';
import { layout, radius, spacing } from '../../theme/tokens';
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
  return <DeleteDialog visible={visible} name={t("Storico delle chat")} title={t("Eliminare tutte le chat?")}
    description={t("Si eliminano anche le bozze non registrate. Le spese già registrate restano.")}
    onDismiss={onDismiss} onConfirm={() => { onRemove(chats.map((chat) => chat.id)); return true; }} />;
}

// "Storico" of the chat: the saved chats by day of their last change. A draft opens to be continued, a registered one to be read.
export function ChatHistory({ remote, onOpen, onRemove, onClose }: { remote: Chats; onOpen: (chat: AiChat) => void; onRemove: (ids: string[]) => void; onClose: () => void }) {
  const { t, formatAmount } = useI18n();
  const { colors } = useTheme();
  const today = todayInRome();
  const dayName = useDayName(today);
  const titleOf = useChatTitle();
  const [removing, setRemoving] = useState<AiChat | null>(null);
  const [clearing, setClearing] = useState(false);
  const days = useMemo(() => {
    const groups = new Map<string, AiChat[]>();
    for (const chat of remote.chats) { const day = aiChatDay(chat); groups.set(day, [...groups.get(day) ?? [], chat]); }
    return [...groups];
  }, [remote.chats]);
  const detail = (chat: AiChat) => {
    const total = aiChatTotal(chat.rows);
    return [!chat.registered && t("Bozza"), chat.rows.length === 1 ? t("1 voce") : t("{p0} voci", { p0: chat.rows.length }), total !== null && formatAmount(total)].filter(Boolean).join(' · ');
  };
  return <Portal><Dialog visible onDismiss={onClose}>
    <Dialog.Title>{t("Storico delle chat")}</Dialog.Title>
    <Dialog.ScrollArea style={styles.area}>
      <ScrollView contentContainerStyle={styles.content} {...{ dataSet: { screenScroll: 'true' } }}>
        {remote.error && <HelperText type="error" accessibilityRole="alert">{t(remote.error)}</HelperText>}
        {remote.ready && !remote.chats.length && <EmptyNote icon={iconShapes.clock} title={t("Nessuna chat")} text={t("Le chat con almeno una voce compaiono qui.")} />}
        {days.map(([day, chats]) => <ListGroup key={day} icon={iconShapes.calendar} label={dayName(day)}>
          {chats.map((chat) => {
            const title = titleOf(chat);
            return <View key={chat.id} style={styles.row}>
              <View style={styles.grow}><ActionRow icon={chat.registered ? iconShapes.checkCircle : iconShapes.pencil} tone={chat.registered ? 'primary' : 'tertiary'} arrow={false}
                title={title} subtitle={detail(chat)} label={`${title}, ${detail(chat)}`} onPress={() => onOpen(chat)} /></View>
              <StateLayerPressable layerColor={colors.error} radius={radius.pill} accessibilityRole="button" accessibilityLabel={t("Elimina la chat {p0}", { p0: title })}
                onPress={() => setRemoving(chat)} style={styles.icon}><SvgIcon shape={iconShapes.trash} size={22} color={colors.error} /></StateLayerPressable>
            </View>;
          })}
        </ListGroup>)}
        {remote.chats.length > 0 && <>
          <Text variant="bodySmall" style={{ color: colors.onSurfaceVariant }}>{t("Restano le ultime {p0} chat registrate e tutte le bozze.", { p0: chatPolicy.maxRegistered })}</Text>
          <DangerButton style={styles.pill} onPress={() => setClearing(true)}
            icon={({ size, color }) => <SvgIcon shape={iconShapes.trash} size={size} color={color} />}>{t("Elimina tutte le chat")}</DangerButton>
        </>}
      </ScrollView>
    </Dialog.ScrollArea>
    <DeleteDialog visible={removing !== null} name={removing ? titleOf(removing) : ''} title={t("Eliminare questa chat?")}
      description={removing?.registered ? t("Le spese registrate restano.") : t("Le voci di questa bozza non sono state registrate e andranno perse.")}
      onDismiss={() => setRemoving(null)} onConfirm={() => { if (removing) onRemove([removing.id]); return true; }} />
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
  return <ListGroup icon={iconShapes.clock} label={t("Storico delle chat")}>
    <DeleteBox label={t("Elimina tutte le chat")} onDelete={remote.chats.length ? () => setClearing(true) : undefined}>
      <ToggleRow icon={iconShapes.clock} title={t("Salva le chat")}
        subtitle={backend.kind === 'local' ? t("Messaggi e voci restano su questo dispositivo.") : t("Messaggi e voci si salvano nel tuo Firebase.")}
        value={ai.settings.keepChats} onChange={(keepChats) => ai.change({ keepChats })} />
    </DeleteBox>
    {remote.error && <HelperText type="error" accessibilityRole="alert">{t(remote.error)}</HelperText>}
    <DeleteAll visible={clearing} chats={remote.chats} onRemove={remote.remove} onDismiss={() => setClearing(false)} />
  </ListGroup>;
}

const styles = StyleSheet.create({
  area: { paddingHorizontal: 0, marginBottom: 0, minHeight: 0 },
  content: { width: '100%', maxWidth: 760, alignSelf: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: spacing.lg },
  row: { flexDirection: 'row', alignItems: 'center' },
  grow: { flex: 1, minWidth: 0 },
  icon: { width: layout.minTouch, height: layout.minTouch, marginRight: spacing.sm, alignItems: 'center', justifyContent: 'center' },
  pill: { borderRadius: radius.pill },
});
