import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { HelperText, Text, useTheme } from 'react-native-paper';
import { DeleteBox } from '../../components/ActionList';
import { DeleteDialog } from '../../components/DeleteAction';
import { useSnackbar } from '../../components/SnackbarHost';
import { Spinner } from '../../components/Spinner';
import type { Category } from '../../domain/category';
import type { SyncedTemplate } from '../../domain/firestore';
import type { RankedMerchant } from '../../domain/merchant';
import { templatePolicy } from '../../domain/template';
import { useI18n } from '../../i18n/I18nProvider';
import { layout } from '../../theme/tokens';
import { useSizeClass } from '../../theme/useSizeClass';
import type { FundChoice } from '../funds/FundField';
import { NewTemplateCard, TemplateCard } from './TemplateCard';
import { TemplateEditor } from './TemplateEditor';
import { templateGrid, useTemplateDetails } from './templateGrid';
import type { RemoteTemplates } from './useRemoteTemplates';

type Props = {
  remote: RemoteTemplates;
  categories: readonly Category[];
  // Active funds (a template may use these).
  fundChoices: readonly FundChoice[];
  // Funds by ID, archived ones included, to name the fund of an older template.
  fundNames: ReadonlyMap<string, string>;
  merchants: readonly RankedMerchant[];
};

// Page of the account menu (below Categories), redrawn as a grid on 25 December on request: a card per template, which opens its
// editor, then the dashed card of a new one. Nuova spesa, where they are used, has its Template button as soon as there is one (27 December,
// on request: the switch is gone). Templates are never spending by themselves.
// Removed on 16 November 2026, reintroduced on 21 November on request (now with "Esercente").
export function TemplatesPage({ remote, categories, fundChoices, fundNames, merchants }: Props) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const compact = useSizeClass() !== 'compact';
  const [editing, setEditing] = useState<SyncedTemplate | 'new' | null>(null);
  const [confirmAll, setConfirmAll] = useState(false);
  const notify = useSnackbar();
  const full = remote.templates.length >= templatePolicy.maxTemplates;
  const detailsOf = useTemplateDetails(categories, fundNames);
  return (
    <View style={styles.root}>
      {remote.error && <HelperText type="error" accessibilityRole="alert">{t(remote.error)}</HelperText>}
      {!remote.ready && !remote.error ? <Spinner label={t("Caricamento…")} /> : <View role="list" aria-label={t("Templates")} style={[templateGrid.grid, compact && templateGrid.wide]}>
        {remote.templates.map((template) => <TemplateCard key={template.id} template={template} details={detailsOf(template)} compact={compact} onPress={() => setEditing(template)} />)}
        <NewTemplateCard compact={compact} disabled={!remote.ready || full} onPress={() => setEditing('new')} />
      </View>}
      {full && <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{t("Hai raggiunto il limite di {p0} template: eliminane uno per aggiungerne altri.", { p0: templatePolicy.maxTemplates })}</Text>}
      {remote.templates.length > 0 && <DeleteBox label={t("Elimina tutti i template")} disabled={!remote.ready} onDelete={() => setConfirmAll(true)} style={styles.box} />}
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
  box: { marginTop: 'auto' },
});
