import { ListGroup, RowBody } from '../../components/ActionList';
import { SelectField } from '../../components/SelectField';
import { iconShapes } from '../../components/SvgIcon';
import { useI18n } from '../../i18n/I18nProvider';
import { FundAvatar, NoFundAvatar } from './FundAvatar';
import type { PreferredDefaults } from '../../domain/preferredDefaults';
import type { SyncedFund } from '../../domain/firestore';

const none = 'none';

type PreferredFunds = Pick<PreferredDefaults, 'fund' | 'listFund'>;

export function PreferredFundCard({ funds, value, onChange }: {
  funds: readonly SyncedFund[]; value: PreferredFunds; onChange: (patch: Partial<PreferredFunds>) => void;
}) {
  const { t } = useI18n();
  const options = [
    { value: none, label: t("Nessuno"), icon: <NoFundAvatar size={24} /> },
    ...funds.map((fund) => ({ value: fund.id, label: fund.name, icon: <FundAvatar fund={fund} size={24} /> })),
  ];
  const current = (id: string) => funds.some((fund) => fund.id === id) ? id : none;
  const pick = (field: keyof PreferredFunds) => (next: string) => onChange({ [field]: next === none ? '' : next });
  return (
    <ListGroup icon={iconShapes.wallet} label={t("Fondi preferiti")}>
      <RowBody>
        <SelectField panel whole label={t("Nuova spesa")} options={options} value={current(value.fund)} onChange={pick('fund')} />
        <SelectField panel whole label={t("Nuove liste")} options={options} value={current(value.listFund)} onChange={pick('listFund')} />
      </RowBody>
    </ListGroup>
  );
}
