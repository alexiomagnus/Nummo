import { ListGroup, RowBody } from '../../components/ActionList';
import { SelectField } from '../../components/SelectField';
import { iconShapes } from '../../components/SvgIcon';
import { useI18n } from '../../i18n/I18nProvider';
import { FundAvatar, NoFundAvatar } from './FundAvatar';
import type { SyncedFund } from '../../domain/firestore';

const none = 'none';

// One preferred fund, for «Nuova spesa» and for a new list alike (a single choice since 29 November, on request).
export function PreferredFundCard({ funds, value, onChange }: {
  funds: readonly SyncedFund[]; value: string; onChange: (id: string) => void;
}) {
  const { t } = useI18n();
  const options = [
    { value: none, label: t("Nessuno"), icon: <NoFundAvatar size={24} /> },
    ...funds.map((fund) => ({ value: fund.id, label: fund.name, icon: <FundAvatar fund={fund} size={24} /> })),
  ];
  return (
    <ListGroup icon={iconShapes.wallet} label={t("Fondo preferito")}>
      <RowBody><SelectField panel whole label={t("Nuova spesa e nuova lista")} options={options}
        value={funds.some((fund) => fund.id === value) ? value : none}
        onChange={(next) => onChange(next === none ? '' : next)} /></RowBody>
    </ListGroup>
  );
}
