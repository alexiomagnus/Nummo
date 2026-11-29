import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isUtcTimestamp } from '../src/domain/contract.ts';
import { isValidDate } from '../src/domain/policy.ts';

// The arithmetic checks (29 November 2026, for reading large archives) must answer exactly like the earlier round trips
// through Date, which every stored record and backup was validated with.
const referenceDate = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
};
const referenceTimestamp = (value: unknown) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)) return false;
  const time = Date.parse(value);
  const canonical = value.includes('.') ? value : value.replace('Z', '.000Z');
  return Number.isFinite(time) && new Date(time).toISOString() === canonical;
};
const pad = (value: number, size = 2) => String(value).padStart(size, '0');
const years = [...Array.from({ length: 60 }, (_, i) => i), ...Array.from({ length: 50 }, (_, i) => 1575 + i), ...Array.from({ length: 30 }, (_, i) => 1885 + i),
  ...Array.from({ length: 130 }, (_, i) => 1990 + i), ...Array.from({ length: 25 }, (_, i) => 2390 + i), ...Array.from({ length: 60 }, (_, i) => 9940 + i)];

test('date civili: stessa risposta del controllo con Date (anni 0–9999, mesi e giorni fuori intervallo)', () => {
  let checked = 0;
  for (const year of years) for (let month = 0; month <= 13; month++) for (let day = 0; day <= 32; day++) {
    const value = `${pad(year, 4)}-${pad(month)}-${pad(day)}`;
    assert.equal(isValidDate(value), referenceDate(value), value);
    checked++;
  }
  for (const value of ['', '2026-1-01', '2026-01-1', '20260101', '2026-01-01T00:00:00Z', ' 2026-01-01', '2026-01-01 ', '+02026-01-01', '2026-٠١-01', 'abcd-ef-gh'])
    assert.equal(isValidDate(value), referenceDate(value), JSON.stringify(value));
  assert.ok(checked > 100_000);
});

test('istanti UTC: stessa risposta del controllo con Date.parse e toISOString', () => {
  const dates = ['2026-11-29', '2024-02-29', '2023-02-29', '2000-02-29', '1900-02-29', '0000-01-01', '9999-12-31', '2026-04-31', '2026-13-01', '2026-00-10'];
  for (const date of dates) for (let hour = 0; hour <= 25; hour++) for (const minute of [0, 1, 30, 59, 60, 61]) for (const second of [0, 59, 60, 99]) {
    for (const millis of ['', '.000', '.999', '.5']) {
      const value = `${date}T${pad(hour)}:${pad(minute)}:${pad(second)}${millis}Z`;
      assert.equal(isUtcTimestamp(value), referenceTimestamp(value), value);
    }
  }
  for (const value of [null, undefined, 0, {}, '2026-11-29T10:00:00+01:00', '2026-11-29T10:00:00.000', '2026-11-29 10:00:00Z', '2026-11-29T10:00Z', '2026-11-29T10:00:00.0000Z'])
    assert.equal(isUtcTimestamp(value), referenceTimestamp(value), JSON.stringify(value));
});
