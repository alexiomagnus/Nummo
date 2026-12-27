import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { Portal } from '../../components/Portal';
import { AppDialog } from '../../components/AppDialog';
import { ListScrollView } from '../../components/ListScrollView';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { useI18n } from '../../i18n/I18nProvider';
import { radius, spacing } from '../../theme/tokens';

// Read-only list of the products ticked when a shopping list was registered as this expense (`list_items`), opened from
// the expense details. Names are user data: shown as saved, never translated.
export function ProductsDialog({ description, products, onClose }: {
  description: string; products: readonly string[]; onClose: () => void;
}) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const count = products.length === 1 ? t("1 prodotto") : t("{p0} prodotti", { p0: products.length });
  return <Portal><AppDialog visible onDismiss={onClose}>
    <AppDialog.Title>{t("Prodotti acquistati")}</AppDialog.Title>
    <AppDialog.Content>
      <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{`${description} • ${count}`}</Text>
    </AppDialog.Content>
    <AppDialog.ScrollArea style={styles.area}><ListScrollView>
      <View {...{ dataSet: { glassGroup: 'true' } }}><View role="list" accessibilityLabel={t("Prodotti acquistati")}>
        {products.map((name, index) => (
          <View key={index} role="listitem" style={styles.item}>
            <View style={[styles.mark, { backgroundColor: colors.secondaryContainer }]}>
              <SvgIcon shape={iconShapes.check} size={18} color={colors.onSecondaryContainer} />
            </View>
            <Text variant="bodyLarge" style={styles.name}>{name}</Text>
          </View>
        ))}
      </View></View>
    </ListScrollView></AppDialog.ScrollArea>
    {/* No "Chiudi": the screen's Back closes it (user's request, 23 November). */}
  </AppDialog></Portal>;
}

const styles = StyleSheet.create({
  // Only the rows draw separators; the area's dividers appear only on an edge that hides rows (AppDialog.ScrollArea).
  area: { minHeight: 0 },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 52, paddingVertical: spacing.sm, paddingHorizontal: spacing.lg },
  mark: { width: 32, height: 32, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  name: { flex: 1, minWidth: 0 },
});
