import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countries, countryChoices, currencyOfCountry } from '../src/domain/country.ts';
import { currencies, currencyOfRegion, isCurrency, mainCurrencies, suggestedCurrency, twoDecimals } from '../src/domain/currency.ts';
import { tripNameError } from '../src/domain/trip.ts';

test('Paesi: codici unici, nomi in due lingue validi per un viaggio, ogni valuta raggiungibile', () => {
  assert.equal(new Set(countries).size, countries.length);
  for (const language of ['it', 'en'] as const) {
    const choices = countryChoices(language);
    assert.equal(new Set(choices.map((country) => country.name)).size, countries.length);
    for (const country of choices) { assert.notEqual(country.name, country.code); assert.equal(tripNameError(country.name), null, country.name); }
  }
  const reached = new Set(countries.map(currencyOfCountry));
  for (const country of countries) assert.ok(isCurrency(currencyOfCountry(country)), country);
  // The Zimbabwe dollar is there to be chosen: people pay in US dollars.
  for (const currency of currencies) if (currency !== 'ZWG') assert.ok(reached.has(currency), currency);
});

test('Paesi: valuta proposta e altri nomi per la ricerca', () => {
  assert.deepEqual(['GB', 'IT', 'JP', 'PA', 'NA', 'TN'].map(currencyOfCountry), ['GBP', 'EUR', 'JPY', 'USD', 'ZAR', 'TND']);
  assert.equal(currencyOfRegion('ZZ'), null);
  const uk = countryChoices('it').find((country) => country.code === 'GB')!;
  assert.equal(uk.name, 'Regno Unito');
  assert.match(uk.keywords, /United Kingdom.*Inghilterra/);
  assert.equal(countryChoices('it').find((country) => country.code === 'HK')!.name, 'Hong Kong');
});

test('valute con tre decimali: solo nei viaggi, scritte con due', () => {
  assert.ok(currencies.includes('TND') && !mainCurrencies.includes('TND') && mainCurrencies.includes('EUR'));
  assert.equal(suggestedCurrency(['ar-KW']), 'EUR');
  assert.deepEqual([twoDecimals('12.750', 'TND'), twoDecimals('0,999', 'TND'), twoDecimals('12.75', 'TND'), twoDecimals('12.750', 'EUR')], ['12.75', '1,00', '12.75', '12.750']);
});
