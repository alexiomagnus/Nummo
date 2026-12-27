import type { ArchiveSnapshot } from '../../services/dataStore';

// Typed to confirm what empties the archive, exactly like this and the same in both languages (27 December, on request).
export const confirmWord = 'Nummo';
export const wordTyped = (text: string): boolean => text.trim() === confirmWord;

// What is about to go: "Spese: 88 · Fondi: 1".
export const archiveCounts = (data: ArchiveSnapshot, t: (text: string) => string): string =>
  ([["Spese", data.expenses.length], ["Spese condivise", data.shared.entries.length], ["Fondi", data.funds.length],
    ["Viaggi", data.trips.length], ["Liste", data.lists.length], ["Templates", data.templates.length]] as const)
    .filter(([, count]) => count > 0).map(([label, count]) => `${t(label)}: ${count}`).join(' · ');
