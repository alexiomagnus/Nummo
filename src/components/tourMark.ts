// Marks what the welcome tour (features/tour) can point at: `data-tour` with a stable name. RN Web's `dataSet` is missing from the
// React Native types: spread it, as AppShell does.
export type TourTarget = 'expense' | 'amount' | 'menu' | (string & {});
export const tourMark = (name: TourTarget) => ({ dataSet: { tour: name } }) as object;
