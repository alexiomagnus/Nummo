import { isUuid } from './contract.ts';

export type PreferredDefaults = { expense: string; list: string; fund: string; listFund: string };

export const emptyPreferredDefaults: PreferredDefaults = { expense: '', list: '', fund: '', listFund: '' };
export const preferredDefaultsError = 'Impossibile salvare le preferenze dell’archivio.';

const valid = (value: unknown): value is string => value === '' || isUuid(value);

export function parsePreferredDefaults(value: unknown): PreferredDefaults {
  const { expense, list, fund, listFund = fund } = (value ?? {}) as Partial<PreferredDefaults>;
  if (!valid(expense) || !valid(list) || !valid(fund) || !valid(listFund)) throw new Error(preferredDefaultsError);
  return { expense, list, fund, listFund };
}

// Keep the historical document shape when both choices match.
export function encodePreferredDefaults({ expense, list, fund, listFund }: PreferredDefaults) {
  return { expense, list, fund, ...(listFund === fund ? {} : { listFund }) };
}

export function legacyDefaultId(value: string): string {
  return valid(value) ? value : '';
}
