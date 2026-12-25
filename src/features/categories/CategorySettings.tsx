import { SearchField } from '../../components/TextField';
import { useI18n } from '../../i18n/I18nProvider';
import { useState, type ReactNode } from 'react';
import { useSizeClass } from '../../theme/useSizeClass';
import { StyleSheet, View } from 'react-native';
import { HelperText, Text, useTheme } from 'react-native-paper';
import { SectionLabel } from '../../components/ActionList';
import { ResetButton } from '../../components/Button';
import { searchKey } from '../../domain/history';
import { isDefaultCategory, type Category, type CategoryIcon, type CategoryUsage } from '../../domain/category';
import { clipToLength, searchPolicy } from '../../domain/policy';
import { CategoryGlyph } from '../../components/CategoryGlyph';
import type { Notify } from '../../components/SnackbarHost';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { TipNote } from '../../components/TipNote';
import { glassSurface } from '../../theme/theme';
import { dashedOutline, radius, spacing } from '../../theme/tokens';
import { CategoryEditor } from './CategoryEditor';
import { categoryChartEntryLimit } from '../dashboard/categoryPresentation';

type Props = {
  categories: readonly Category[];
  error: string | null;
  ready: boolean;
  notify: Notify;
  // "Ripristina le categorie predefinite": adds back the default categories missing by name, nothing else (user's request, 25
  // November).
  onResetDefaults?: () => Promise<void>;
  // Expenses and subscriptions per category; null while they are not loaded (deleting waits: a used category is never deleted).
  usage: ReadonlyMap<string, CategoryUsage> | null;
  canAddDefaults: boolean;
  // Resolves with the new category's ID (null when it was not saved).
  onCreate: (name: string, icon: CategoryIcon | null) => Promise<string | null>;
  onDelete: (id: string) => boolean | Promise<boolean>;
  onUpdate: (id: string, name: string, icon: CategoryIcon | null, expected: Category) => boolean | Promise<boolean>;
};

export function CategorySettings({ categories, error, ready, notify, onResetDefaults, canAddDefaults, usage, onCreate, onDelete, onUpdate }: Props) {
  const { t } = useI18n();
  const theme = useTheme();
  const compact = useSizeClass() === 'compact';
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState(false);
  ready = ready && !busy;
  // A category used by expenses or subscriptions is not deleted (22 November, user's choice): the dialog says why, "Chiudi" only.
  const inUse = (id: string) => { const used = usage?.get(id); return Boolean(used && used.expenses + used.subscriptions > 0); };
  const blockedText = (id: string) => {
    const used = usage?.get(id) ?? { expenses: 0, subscriptions: 0 };
    const parts = [
      used.expenses > 0 ? (used.expenses === 1 ? t("1 spesa") : t("{p0} spese", { p0: used.expenses })) : '',
      used.subscriptions > 0 ? (used.subscriptions === 1 ? t("1 abbonamento") : t("{p0} abbonamenti", { p0: used.subscriptions })) : '',
    ].filter(Boolean);
    const users = parts.length === 2 ? t("{p0} e {p1}", { p0: parts[0] ?? "", p1: parts[1] ?? "" }) : parts[0] ?? '';
    return used.expenses + used.subscriptions === 1
      ? t("La usa {p0}. Per eliminarla, cambiane prima la categoria, oppure rinominala qui.", { p0: users })
      : t("La usano {p0}. Per eliminarla, cambia prima la loro categoria, oppure rinominala qui.", { p0: users });
  };
  // 'new': the editor creates a category.
  const [editing, setEditing] = useState<Category | 'new' | null>(null);

  const shown = filter ? categories.filter((category) => searchKey(category.label).includes(searchKey(filter))) : categories;
  const defaults = shown.filter((category) => isDefaultCategory(category.label, t));
  const own = shown.filter((category) => !defaults.includes(category));
  return (
      <View style={styles.root}>
        {error && !editing && <HelperText type="error" accessibilityRole="alert">{t(error)}</HelperText>}
        {categories.length > 8 && (
          <SearchField label={t("Cerca categoria")} value={filter} onChange={(value) => setFilter(clipToLength(value, searchPolicy.maxQueryLength))} />
        )}
        {categories.length === 0 && ready && (
          <View style={styles.empty}>
            <Text variant="bodyLarge" style={{ color: theme.colors.onSurfaceVariant }}>{t("Nessuna categoria.")}</Text>
          </View>
        )}
        {/* Grids of icons (26 December, on request, chosen among six drawings): a tap opens the editor, with the deletion inside. The defaults
            first, then the user's own (added, or a default renamed), whose first tile creates one; it leaves the results of a search alone. */}
        {defaults.length > 0 && <CategoryGrid icon={iconShapes.tag} label={t("Predefinite")} categories={defaults} onEdit={setEditing} />}
        {(own.length > 0 || !filter) && <CategoryGrid icon={iconShapes.pencil} label={t("Le tue")} categories={own} onEdit={setEditing}
          create={!filter && <View role="listitem" style={styles.cell}>
            <StateLayerPressable layerColor={theme.colors.onSurface} radius={radius.group} accessibilityRole="button" accessibilityLabel={t("Nuova categoria")} aria-haspopup="dialog"
              disabled={!ready} onPress={() => setEditing('new')} style={[styles.tile, styles.newTile, { borderColor: theme.colors.outline }]}>
              <SvgIcon shape={iconShapes.plus} size={28} color={theme.colors.primary} />
              <Text variant="labelLarge" style={[styles.name, { color: theme.colors.primary }]}>{t("Nuova categoria")}</Text>
            </StateLayerPressable>
          </View>} />}
        {Boolean(filter) && shown.length === 0 && <Text variant="bodyLarge" style={{ color: theme.colors.onSurfaceVariant }}>{t("Nessun risultato.")}</Text>}
        {/* Restores the default categories that are missing by name, including when the list is empty. */}
        {onResetDefaults && <View style={compact ? undefined : styles.start}>
          <ResetButton disabled={!canAddDefaults || busy}
            onPress={() => { setBusy(true); void onResetDefaults().finally(() => setBusy(false)); }}>
            {t("Ripristina le categorie predefinite")}
          </ResetButton>
        </View>}
        {/* At the foot of the page, as in the others (25 December, on request). */}
        <TipNote id="categories.chart-limit" icon={iconShapes.chart}
          text={t("Nella pagina Analisi, il grafico a ciambella e a blocchi mostrano fino a {p0} voci. Le categorie con meno spese possono confluire nella sezione Altre categorie.", { p0: categoryChartEntryLimit })} />
        {editing === 'new' && <CategoryEditor categories={categories} ready={ready} error={error} close={() => setEditing(null)}
          onSave={async (name, icon) => {
            const saved = await onCreate(name, icon) !== null;
            if (saved) notify("Categoria creata.");
            return saved;
          }} />}
        {editing && editing !== 'new' && <CategoryEditor key={editing.id} record={editing} categories={categories} ready={ready} error={error}
          onSave={async (nextName, nextIcon) => {
            const saved = await onUpdate(editing.id, nextName, nextIcon, editing);
            if (saved) notify("Categoria aggiornata.");
            return saved;
          }}
          deletion={{ disabled: usage === null, run: () => onDelete(editing.id), blocked: inUse(editing.id) ? blockedText(editing.id) : undefined,
            title: inUse(editing.id) ? t("La categoria {p0} è in uso", { p0: editing.label }) : t("Eliminare la categoria {p0}?", { p0: editing.label }) }}
          close={() => setEditing(null)} />}
      </View>
  );
}

function CategoryGrid({ icon, label, categories, create, onEdit }: { icon: string; label: string; categories: readonly Category[]; create?: ReactNode; onEdit: (category: Category) => void }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const compact = useSizeClass() === 'compact';
  return (
    <View style={styles.section} {...({ role: 'region', 'aria-label': label } as object)}>
      <SectionLabel icon={icon} label={label} />
      <View role="list" aria-label={label} style={[styles.grid, !compact && styles.gridWide]}>
        {create}
        {categories.map((category) => <View key={category.id} role="listitem" style={styles.cell}>
          <StateLayerPressable layerColor={colors.onSurface} radius={radius.group} accessibilityRole="button" accessibilityLabel={t("Modifica {p0}", { p0: category.label })}
            aria-haspopup="dialog" onPress={() => onEdit(category)} style={[styles.tile, glassSurface(colors)]}>
            {category.icon ? <CategoryGlyph icon={category.icon} size={36} /> : <SvgIcon shape={iconShapes.tag} size={32} color={colors.onSurfaceVariant} />}
            <Text variant="bodyMedium" numberOfLines={3} style={styles.name}>{category.label}</Text>
          </StateLayerPressable>
        </View>)}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  root: { gap: spacing.lg },
  // Three in a row on phones, two on the narrowest: the longest default name stays on one line. More in wider windows.
  grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(104px, 1fr))', gap: spacing.sm } as object,
  gridWide: { gridTemplateColumns: 'repeat(auto-fill, minmax(132px, 1fr))' } as object,
  cell: { minWidth: 0 },
  tile: { flexGrow: 1, minHeight: 112, alignItems: 'center', justifyContent: 'center', gap: spacing.sm, paddingHorizontal: spacing.xs, paddingVertical: spacing.md },
  newTile: dashedOutline,
  name: { textAlign: 'center', fontSize: 13, letterSpacing: 0, maxWidth: '100%', overflowWrap: 'anywhere' } as object,
  empty: { gap: spacing.sm },
  start: { alignSelf: 'flex-start', marginTop: spacing.sm },
});
