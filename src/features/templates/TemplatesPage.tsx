import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { HelperText, Text, useTheme } from 'react-native-paper';
import { ToggleRow } from '../../components/ActionList';
import { DeleteDialog } from '../../components/DeleteAction';
import { useSnackbar } from '../../components/SnackbarHost';
import { Spinner } from '../../components/Spinner';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { iconShapes } from '../../components/SvgIcon';
import type { Category } from '../../domain/category';
import type { SyncedTemplate } from '../../domain/firestore';
import type { RankedMerchant } from '../../domain/merchant';
import { templatePolicy } from '../../domain/template';
import { useI18n } from '../../i18n/I18nProvider';
import { glassOf, glassSurface } from '../../theme/theme';
import { layout, radius, spacing } from '../../theme/tokens';
import type { FundChoice } from '../funds/FundField';
import { NewTemplateCard, TemplateCard } from './TemplateCard';
import { TemplateEditor } from './TemplateEditor';
import type { RemoteTemplates } from './useRemoteTemplates';

type Props = {
  remote: RemoteTemplates;
  categories: readonly Category[];
  // Active funds (a template may use these).
  fundChoices: readonly FundChoice[];
  // Funds by ID, archived ones included, to name the fund of an older template.
  fundNames: ReadonlyMap<string, string>;
  merchants: readonly RankedMerchant[];
  enabled: boolean;
  onToggle: (enabled: boolean) => void;
  // Opens "Nuova spesa" filled from the template; nothing is saved.
  onUse: (template: SyncedTemplate) => void;
};

// Page of the account menu (below Categories), redrawn as a grid on 25 December on request: a card per template, which fills "Nuova
// spesa", then the dashed card of a new one. The title row, with the count, is drawn by the workspace. The switch only shows or hides the
// Template button of Nuova spesa (off by default): the cards work either way. Templates are never spending by themselves.
// Removed on 16 November 2026, reintroduced on 21 November on request (now with "Esercente").
export function TemplatesPage({ remote, categories, fundChoices, fundNames, merchants, enabled, onToggle, onUse }: Props) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const [editing, setEditing] = useState<SyncedTemplate | 'new' | null>(null);
  const [confirmAll, setConfirmAll] = useState(false);
  const notify = useSnackbar();
  const labels = useMemo(() => new Map(categories.map((category) => [category.id, category.label])), [categories]);
  const full = remote.templates.length >= templatePolicy.maxTemplates;
  // Fund and merchant; the category only when there is neither, so the line is never empty.
  const detailsOf = (template: SyncedTemplate) => [template.fund_id ? fundNames.get(template.fund_id) ?? t("Fondo eliminato") : null, template.merchant].filter(Boolean).join(' • ')
    || (labels.get(template.category_id) ?? t("Categoria eliminata"));
  return (
    <View style={styles.root}>
      {remote.error && <HelperText type="error" accessibilityRole="alert">{t(remote.error)}</HelperText>}
      {!remote.ready && !remote.error ? <Spinner label={t("Caricamento…")} /> : <View role="list" aria-label={t("Templates")} style={styles.grid}>
        {remote.templates.map((template) => <TemplateCard key={template.id} template={template} details={detailsOf(template)}
          onUse={() => onUse(template)} onEdit={() => setEditing(template)} />)}
        <NewTemplateCard disabled={!remote.ready || full} onPress={() => setEditing('new')} />
      </View>}
      {full && <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{t("Hai raggiunto il limite di {p0} template: eliminane uno per aggiungerne altri.", { p0: templatePolicy.maxTemplates })}</Text>}
      {/* One box at the foot of the page: the switch and, under a line, the deletion of every template (22 November, on request). */}
      <View style={[styles.box, glassSurface(colors)]}>
        <ToggleRow icon={iconShapes.template} title={t("Pulsante in Nuova spesa")} value={enabled} onChange={onToggle} />
        {remote.templates.length > 0 && <StateLayerPressable layerColor={colors.error} accessibilityRole="button" accessibilityLabel={t("Elimina tutti i template")}
          disabled={!remote.ready} onPress={() => setConfirmAll(true)} style={[styles.removeAll, { borderTopColor: glassOf(colors).glassBorder }]}>
          <Text variant="titleMedium" style={{ color: colors.error }}>{t("Elimina tutti i template")}</Text>
        </StateLayerPressable>}
      </View>
      <DeleteDialog visible={confirmAll} name={t("tutti i template")}
        title={remote.templates.length === 1 ? t("Eliminare 1 template?") : t("Eliminare {p0} template?", { p0: remote.templates.length })}
        description={t("Le spese già salvate non cambiano. L’operazione non può essere annullata.")}
        onDismiss={() => setConfirmAll(false)}
        onConfirm={() => {
          const removed = remote.removeAll(remote.templates);
          if (removed > 0) notify(removed === 1 ? t("1 template eliminato.") : t("{p0} template eliminati.", { p0: removed }));
          return true;
        }} />
      {editing && <TemplateEditor template={editing === 'new' ? undefined : editing} categories={categories} fundChoices={fundChoices} merchants={merchants} error={remote.error}
        onSave={(data) => {
          if (editing !== 'new') return remote.update(editing, data);
          const created = remote.create(data);
          if (created) notify("Template creato.");
          return created;
        }} onDelete={editing === 'new' ? undefined : () => remote.remove(editing)} close={() => setEditing(null)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  // As tall as the page, so the box stays at its foot with few templates.
  root: { width: '100%', flexGrow: 1, gap: layout.sectionGap },
  // Rows as tall as their tallest card.
  grid: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: spacing.md } as object,
  box: { marginTop: 'auto', borderRadius: radius.group, overflow: 'hidden' },
  removeAll: { minHeight: layout.controlHeight, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderTopWidth: 1 },
});
