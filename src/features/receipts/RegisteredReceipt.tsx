import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { aiChatTotal, type AiChat } from '../../domain/aiChat';
import type { Category } from '../../domain/category';
import { parseAmountMinor } from '../../domain/expense';
import { recurrenceLabels } from '../../domain/recurrence';
import { useI18n } from '../../i18n/I18nProvider';
import { layout, radius, spacing } from '../../theme/tokens';
import { moneyOf } from '../trips/tripText';
import { paperTooth, tornPaper } from './PaperReceipt';

// The expenses a registered text became: whether one still exists, and its editor.
export type SavedEntries = Readonly<{ has: (id: string) => boolean; open: (id: string) => void }>;

// A registered text as a receipt: its entries as they were registered, their total and what was written (26 December, on request, chosen
// among six drawings). A tap on an entry opens the expense, which may have changed since.
export function RegisteredReceipt({ chat, text, categories, saved }: { chat: AiChat; text: string; categories: readonly Category[]; saved: SavedEntries }) {
  const { t, language, locale, formatAmount, formatDate, currency } = useI18n();
  const { colors } = useTheme();
  const muted = { color: colors.onSurfaceVariant };
  const rule = { borderTopColor: colors.outlineVariant };
  const total = aiChatTotal(chat.rows, currency);
  // A registered text never changes again: its last change is the registration.
  const when = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeStyle: 'short' }).format(new Date(chat.updated_at));
  return <View style={styles.receipt}>
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.paper, { backgroundColor: colors.elevation.level3 }]} />
    <View style={styles.head}>
      <Text variant="titleLarge" accessibilityRole="header" aria-level={2} style={styles.strong}>{t("Registrato")}</Text>
      <Text variant="bodySmall" style={muted}>{when}</Text>
    </View>
    <View role="list">
      {chat.rows.map((row, index) => {
        const amount = parseAmountMinor(row.amount);
        const title = row.description || t("Senza descrizione");
        const value = amount === null ? '' : moneyOf(row.trip?.currency ?? currency, currency, language).local(amount);
        const exists = saved.has(row.id);
        const detail = exists
          ? [row.repeat && row.recurrence && t(recurrenceLabels[row.recurrence]), row.date && formatDate(row.date), categories.find((c) => c.id === row.categoryId)?.label].filter(Boolean).join(' · ')
          : t("La spesa non esiste più");
        const body = <>
          <View style={styles.name}>
            <View style={styles.title}>
              <Text variant="bodyLarge" style={[styles.strong, styles.wrap]}>{title}</Text>
              {exists && <SvgIcon shape={iconShapes.chevronRight} size={16} color={colors.onSurfaceVariant} />}
            </View>
            <Text variant="bodySmall" style={muted}>{detail}</Text>
          </View>
          <Text variant="bodyLarge" style={styles.amount}>{value}</Text>
        </>;
        return <View key={row.id} role="listitem" style={[styles.line, index > 0 && [styles.rule, rule]]}>
          {exists ? <StateLayerPressable layerColor={colors.onSurface} radius={radius.tile} accessibilityRole="button" accessibilityLabel={t("Apri {p0}, {p1}", { p0: title, p1: value })}
            onPress={() => saved.open(row.id)} style={styles.entry}>{body}</StateLayerPressable> : <View style={styles.entry}>{body}</View>}
        </View>;
      })}
    </View>
    {total !== null && <View style={[styles.total, styles.rule, rule]}>
      <Text variant="titleLarge" style={styles.strong}>{t("Totale")}</Text>
      <Text variant="titleLarge" style={styles.amount}>{formatAmount(total)}</Text>
    </View>}
    {!!text && <View style={styles.written}>
      <Text variant="bodySmall" style={muted}>{t("Hai scritto")}</Text>
      <Text variant="bodyMedium" style={styles.wrap}>{text}</Text>
    </View>}
  </View>;
}

const styles = StyleSheet.create({
  receipt: { width: '100%', maxWidth: 440, alignSelf: 'center', paddingHorizontal: spacing.xl, paddingTop: spacing.xl, paddingBottom: spacing.xl + paperTooth },
  paper: { borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card, ...tornPaper } as object,
  head: { alignItems: 'center', marginBottom: spacing.md },
  strong: { fontWeight: '600' },
  wrap: { flexShrink: 1, overflowWrap: 'anywhere' } as object,
  line: { paddingVertical: spacing.xs },
  rule: { borderTopWidth: 2, borderStyle: 'dashed' },
  // The hover and pressed tint reaches past the texts, which stay in line with the total.
  entry: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: layout.minTouch, marginHorizontal: -spacing.sm, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs },
  name: { flex: 1, minWidth: 0 },
  title: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  amount: { fontWeight: '600', fontVariant: ['tabular-nums'] },
  total: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: spacing.md, paddingVertical: spacing.md },
  written: { gap: 2 },
});
