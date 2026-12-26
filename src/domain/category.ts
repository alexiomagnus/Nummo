export type Category = Readonly<{ id: string; label: string; icon: CategoryIcon | null }>;

// Stable IDs of the outline glyphs in src/components/categoryGlyphs.ts (kept in sync by tests).
export const categoryIconLabels = {
  cart: 'carrello', burger: 'hamburger', pizza: 'pizza', pasta: 'piatto di pasta', popcorn: 'popcorn',
  coffee: 'caffè', heart: 'cuore',
  gamepad: 'videogioco', bag: 'borsa della spesa', box: 'pacco',
  house: 'casa', key: 'chiave', bulb: 'lampadina', gift: 'regalo', shirt: 'maglietta',
  paw: 'zampa', dumbbell: 'manubrio', coin: 'moneta',
  wallet: 'portafoglio', bank: 'banca', cash: 'contanti', safe: 'cassaforte', growth: 'investimenti',
  train: 'treno',
  bike: 'bicicletta',
  fuel: 'carburante',
  wifi: 'internet',
  music: 'musica',
  film: 'cinema',
  camera: 'fotocamera',
  sofa: 'divano',
  cake: 'dolce',
  laptop: 'computer',
  piggy: 'risparmio',
  cross: 'salute',
  sparkles: 'svago',
  tv: 'televisione',
  utensils: 'posate',
  heartpulse: 'salute e battito',
  cloud: 'nuvola',
} as const;
// IDs deleted outright before icons were retired (8–12 November 2026, a mistake: categories, funds and backups that used
// one became unreadable). Valid again (20 November), never offered by the picker; drawn only as outlines (the colourful
// and pixel styles fall back to them). Same strings in both icon lists of firestore.rules.
export const legacyCategoryIconLabels = {
  baby: 'bambino',
  bed: 'viaggi e hotel',
  beer: 'birra',
  book: 'libro',
  briefcase: 'lavoro',
  bus: 'autobus',
  car: 'auto',
  droplet: 'acqua',
  ellipsis: 'altro',
  flame: 'gas',
  graduation: 'istruzione',
  leaf: 'pianta',
  phone: 'telefono',
  pill: 'medicina',
  plane: 'aereo',
  receipt: 'ricevuta',
  scissors: 'forbici',
  shield: 'assicurazione',
  star: 'stella',
  ticket: 'biglietto',
  tree: 'natura',
  umbrella: 'ombrello',
  wine: 'vino',
  wrench: 'chiave inglese',
} as const;
// IDs with a drawing in all three styles (the colourful and pixel tables are keyed by these).
export type ActiveCategoryIcon = keyof typeof categoryIconLabels;
export type CategoryIcon = ActiveCategoryIcon | keyof typeof legacyCategoryIconLabels;
export const activeCategoryIcons = Object.keys(categoryIconLabels) as ActiveCategoryIcon[];
export const legacyCategoryIcons = Object.keys(legacyCategoryIconLabels) as CategoryIcon[];
export const categoryIcons: readonly CategoryIcon[] = [...activeCategoryIcons, ...legacyCategoryIcons];
// Every valid ID with its accessible name (Italian source text, translated at the UI boundary).
export const allCategoryIconLabels: Readonly<Record<CategoryIcon, string>> = { ...categoryIconLabels, ...legacyCategoryIconLabels };
// Retired icons: still valid in records, backups and Rules (existing categories keep them and keep their drawing), but
// no longer offered by the picker. Removing an ID outright would make archives that use it unreadable.
export const retiredCategoryIcons: readonly CategoryIcon[] = ['sofa', ...legacyCategoryIcons];
export const selectableCategoryIcons = categoryIcons.filter((icon) => !retiredCategoryIcons.includes(icon));

export function isCategoryIcon(value: unknown): value is CategoryIcon {
  return typeof value === 'string' && (categoryIcons as readonly string[]).includes(value);
}

export function normalizeCategoryName(name: string): string {
  return name.normalize('NFC').trim().replace(/\s+/gu, ' ');
}

// Longest category name (mirrored by firestore.rules); the fields stop accepting characters at this length.
export const maxCategoryNameLength = 40;

export function categoryNameError(name: string, categories: readonly Category[]): string | null {
  const label = normalizeCategoryName(name);
  if (!label) return 'Inserisci il nome della categoria.';
  if (Array.from(label).length > maxCategoryNameLength) return 'Usa al massimo 40 caratteri.';
  if (categories.some((category) => category.label.toLocaleLowerCase('it') === label.toLocaleLowerCase('it'))) {
    return 'Esiste già una categoria con questo nome.';
  }
  return null;
}

// Created once for a new, empty archive (seedDefaults.ts), or on request from the Categories page ("Ripristina le categorie
// predefinite", with or without categories). `en`: the name an archive created in English saved, the same as in src/i18n/en.ts (tests).
export const defaultCategories: readonly { label: string; en: string; icon: CategoryIcon }[] = [
  { label: 'Alimentari', en: 'Groceries', icon: 'cart' },
  { label: 'Casa', en: 'Home', icon: 'house' },
  { label: 'Intrattenimento', en: 'Entertainment', icon: 'popcorn' },
  { label: 'Regali', en: 'Gifts', icon: 'gift' },
  { label: 'Ristorazione', en: 'Dining out', icon: 'utensils' },
  { label: 'Salute', en: 'Health', icon: 'heartpulse' },
  { label: 'Servizi digitali', en: 'Digital services', icon: 'cloud' },
  { label: 'Shopping', en: 'Shopping', icon: 'shirt' },
  { label: 'Tecnologia', en: 'Technology', icon: 'laptop' },
  { label: 'Trasporti', en: 'Transport', icon: 'train' },
  { label: 'Videogame', en: 'Video games', icon: 'gamepad' },
];

// Alphabetical, as every list and menu shows them: the archive returns them by ID, which is random.
export function sortCategories<T extends Category>(categories: readonly T[]): T[] {
  return [...categories].sort((a, b) => a.label.localeCompare(b.label, 'it', { sensitivity: 'base' }) || a.id.localeCompare(b.id));
}

// How many expenses and subscriptions (recurring series) use each category: a category in use is not deleted (22 November,
// user's choice): its records would keep pointing to nothing. Lists and templates already show a missing category, so they
// do not count.
export type CategoryUsage = Readonly<{ expenses: number; subscriptions: number }>;
export function categoryUsage(records: readonly { category_id: string | null; recurrence: unknown }[]): Map<string, CategoryUsage> {
  const usage = new Map<string, CategoryUsage>();
  for (const record of records) {
    if (!record.category_id) continue;
    const current = usage.get(record.category_id) ?? { expenses: 0, subscriptions: 0 };
    usage.set(record.category_id, record.recurrence ? { ...current, subscriptions: current.subscriptions + 1 } : { ...current, expenses: current.expenses + 1 });
  }
  return usage;
}

type DefaultCategory = (typeof defaultCategories)[number];
const nameKey = (name: string) => normalizeCategoryName(name).toLowerCase();

// The default a name stands for (case and spaces ignored), in either language of the app whatever the current one is.
function defaultCategoryOf(label: string): DefaultCategory | undefined {
  const name = nameKey(label);
  return defaultCategories.find((category) => nameKey(category.label) === name || nameKey(category.en) === name);
}

// The Categories page lists the defaults apart from the user's own (26 December, on request).
export const isDefaultCategory = (label: string): boolean => defaultCategoryOf(label) !== undefined;

// The defaults named in the current language (26 December, on request): only what is shown, the archive keeps the name saved. An
// archive with both names of the same default ("Casa" and "Home") shows them as saved, or two categories would look the same.
export function localizeDefaultCategories<T extends Category>(categories: readonly T[], translate: (label: string) => string): T[] {
  const defaults = categories.map((category) => defaultCategoryOf(category.label));
  return categories.map((category, index) => {
    const standard = defaults[index];
    if (!standard || defaults.indexOf(standard) !== defaults.lastIndexOf(standard)) return category;
    const label = translate(standard.label);
    return nameKey(label) === nameKey(category.label) ? category : { ...category, label };
  });
}

// A category by name, for a link or a file: the exact name first, then the same default in the other language.
export function findCategoryByName<T extends Pick<Category, 'label'>>(categories: readonly T[], name: string): T | undefined {
  const exact = categories.find((category) => nameKey(category.label) === nameKey(name));
  const standard = defaultCategoryOf(name);
  return exact ?? (standard && categories.find((category) => defaultCategoryOf(category.label) === standard));
}

// "Ripristina le categorie predefinite": the defaults (named in the current language by `translate`) that no category stands for
// yet, in either language. Existing categories are never changed or removed.
export function missingDefaultCategories(existing: readonly { label: string }[], translate: (label: string) => string): { label: string; icon: CategoryIcon }[] {
  const taken = new Set(existing.map((category) => defaultCategoryOf(category.label)));
  return defaultCategories.filter((category) => !taken.has(category)).map(({ label, icon }) => ({ label: translate(label), icon }));
}
