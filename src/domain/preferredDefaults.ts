import { isUuid } from './contract.ts';

export type PreferredDefaults = { expense: string; list: string; fund: string };

export const emptyPreferredDefaults: PreferredDefaults = { expense: '', list: '', fund: '' };
export const preferredDefaultsError = 'Impossibile salvare le preferenze dell’archivio.';

const valid = (value: unknown): value is string => value === '' || isUuid(value);

export function parsePreferredDefaults(value: unknown): PreferredDefaults {
  const { expense, list, fund } = (value ?? {}) as Partial<PreferredDefaults>;
  if (!valid(expense) || !valid(list) || !valid(fund)) throw new Error(preferredDefaultsError);
  // Older archives can also contain listFund. The expense fund is now shared.
  return { expense, list, fund };
}

export function legacyDefaultId(value: string): string {
  return valid(value) ? value : '';
}
