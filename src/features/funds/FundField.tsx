import { View } from 'react-native';
import { SelectField } from '../../components/SelectField';
import { noFund, type Fund } from '../../domain/funds';
import { useI18n } from '../../i18n/I18nProvider';
import { FundAvatar, NoFundAvatar } from './FundAvatar';

// What the expense form needs to know about a fund: what remains of this month's budget (no balance is shown since
// 16 November 2026).
export type FundChoice = Readonly<{ fund: Fund; remaining: number | null }>;
// Explicit "no fund" choice.
export { noFund };

// Fund paying the expense. Shown only when at least one fund exists, so the form is unchanged for those who do not use
// funds. Nothing is written below it (no remaining or exceeded budget since 17 November); nothing is ever blocked.
// `repay`: somebody else paid, so the fund is the one that will give the share back. The field says it until a fund is chosen,
// then shows only its picture and name on the left, like any other fund (user's request, 2 January 2027).
export function FundField({ repay = false, choices, value, error, disabled, onChange }: {
  repay?: boolean; choices: readonly FundChoice[]; value: string; error?: string; disabled?: boolean; onChange: (value: string) => void;
}) {
  const { t } = useI18n();
  const selected = choices.find((choice) => choice.fund.id === value);
  const options = [
    // "Nessun fondo" first (user's request, 26 November).
    { value: noFund, label: t("Nessun fondo"), icon: <NoFundAvatar size={24} /> },
    ...choices.map(({ fund }) => ({ value: fund.id, label: fund.archived ? t("{p0} (archiviato)", { p0: fund.name }) : fund.name, icon: <FundAvatar fund={fund} size={24} /> })),
  ];
  return (
    <View>
      <SelectField panel whole search={t("Cerca fondo")} emptyLabel={t("Nessuno")} emptyValue={noFund} label={repay ? t("Fondo per il rimborso") : t("Fondo")} options={options} value={selected ? value : value === noFund ? noFund : ''} disabled={disabled} error={error} onChange={onChange} />
      {/* No budget line under the field: "Budget residuo del mese" and "Budget del mese superato" were removed on request (17 November). */}
    </View>
  );
}
