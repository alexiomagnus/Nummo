import { ListGroup, RowBody } from '../../components/ActionList';
import { SelectField } from '../../components/SelectField';
import { iconShapes } from '../../components/SvgIcon';
import { useI18n } from '../../i18n/I18nProvider';
import { FundAvatar, NoFundAvatar } from './FundAvatar';
import type { SyncedFund } from '../../domain/firestore';

const none = 'none';

// Separate defaults for the expense form and the fund saved with a new list.
export function PreferredFundCard({ funds, expense, list, onExpenseChange, onListChange }: {
  funds: readonly SyncedFund[]; expense: string; list: string;
  onExpenseChange: (id: string) => void; onListChange: (id: string) => void;
}) {
  const { t } = useI18n();
  const options = [
    { value: none, label: t("Nessuno"), icon: <NoFundAvatar size={24} /> },
    ...funds.map((fund) => ({ value: fund.id, label: fund.name, icon: <FundAvatar fund={fund} size={24} /> })),
  ];
  const fields = [
    { label: t("Nuova spesa"), value: expense, onChange: onExpenseChange },
    { label: t("Nuova lista"), value: list, onChange: onListChange },
  ];
  return (
    <ListGroup icon={iconShapes.wallet} label={t("Fondo preferito")}>
      {fields.map(({ label, value, onChange }) => (
        <RowBody key={label}><SelectField panel whole label={label} options={options}
          value={funds.some((fund) => fund.id === value) ? value : none}
          onChange={(next) => onChange(next === none ? '' : next)} /></RowBody>
      ))}
    </ListGroup>
  );
}
