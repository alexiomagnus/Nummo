export const expensePolicy = {
  // 999.999.999,99 € since 22 November (user's request, for completeness: 9 whole digits and 2 decimals); 99.999,99 € before.
  // Far below Number.MAX_SAFE_INTEGER, also when many are added up.
  maxAmountMinor: 99_999_999_999,
  maxDescriptionLength: 100,
  minDate: '2000-01-01',
} as const;

// Search fields (Categorie, Spese, Abbonamenti): 30 characters are enough for any word or name to look for (user's request,
// 22 November; before, as long as what they search).
export const searchPolicy = { maxQueryLength: 30 } as const;

// Typing or pasting stops at `max` characters, counted as the length check counts them (code points: an emoji is one).
export function clipToLength(text: string, max: number): string {
  const chars = Array.from(text);
  return chars.length > max ? chars.slice(0, max).join('') : text;
}

// The civil date where the device is (Rome everywhere until 27 December 2026: in New York an evening expense was dated tomorrow).
// Read from the clock of the device at every call, without a formatter: it follows a journey, and today's date is asked for many
// times while the workspace first renders.
export function civilToday(now = new Date()): string {
  const two = (value: number) => String(value).padStart(2, '0');
  return `${String(now.getFullYear()).padStart(4, '0')}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

// The latest civil date anywhere on Earth now (UTC+14, as in the Rules). A backup made east of here may hold dates of "tomorrow":
// they are valid data, not a corrupted file.
export function latestCivilDate(now = Date.now()): string {
  return new Date(now + 14 * 3_600_000).toISOString().slice(0, 10);
}

// Days of a month in the proleptic Gregorian calendar (the one of Date and toISOString).
export function daysInMonth(year: number, month: number): number {
  if (month === 2) return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28;
  return month === 4 || month === 6 || month === 9 || month === 11 ? 30 : 31;
}

// Civil date "YYYY-MM-DD" that exists in the calendar. Checked arithmetically: the same answer as a round trip through
// Date and toISOString (tests/dateValidation.test.ts), without building a Date for each of the thousands of records that
// every read of the archive validates (29 November 2026: a third of the time of reading 7 500 expenses).
export function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  return month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(Number(value.slice(0, 4)), month);
}

// Shopping lists (mirrored by firestore.rules). Item names are joined by '\n' in the expense that registers a list.
export const listPolicy = {
  maxNameLength: 40,
  maxItemLength: 60,
  // Products per list: 500 (100 until 22 November, on request). Duplicating or deleting a full list is one batch of 501 writes:
  // Firestore no longer limits writes per commit (since March 2023; 10 MiB per request remains).
  maxItems: 500,
  maxPosition: 999_999_999,
} as const;
