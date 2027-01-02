import { KindCards } from '../../components/KindCards';
import { iconShapes } from '../../components/SvgIcon';
import { useI18n } from '../../i18n/I18nProvider';

// What a new group is (2 January 2027, on request, chosen among six drawings; a switch before). `canSync` false: this archive cannot host one
// (Standard), and the card says why.
export function GroupKindCards({ synced, canSync, disabled, onChange }: { synced: boolean; canSync: boolean; disabled: boolean; onChange: (synced: boolean) => void }) {
  const { t } = useI18n();
  return <KindCards label={t("Tipo di gruppo")} second={synced} disabled={disabled} onChange={onChange} choices={[
    { icon: iconShapes.smartphone, title: t("Personale"), line: t("Solo tu lo vedi e lo aggiorni.") },
    { icon: iconShapes.cloud, title: t("Sincronizzato"), line: canSync ? t("Ognuno registra dal proprio dispositivo.") : t("Crearne uno richiede la modalità Avanzata."), disabled: !canSync },
  ]} />;
}
