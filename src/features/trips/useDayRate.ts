import { useEffect, useState } from 'react';
import type { Currency } from '../../domain/currency';
import type { Trip } from '../../domain/trip';
import { isFresh, knownRate, latestRate } from '../../services/exchangeRate';

// The same rate without asking for it, for a trip chosen elsewhere.
export const tripRate = (trip: Trip, home: Currency): string => (!trip.fixed_rate && trip.currency !== home && knownRate(trip.currency, home)?.rate) || trip.rate;

// The rate a new expense of this trip starts from: the one written by hand in the trip, or the latest of the service (27 December, on
// request). Asked in silence while Nuova spesa is shown: until the answer, or offline, the last known one holds. Expenses already saved
// and the trip itself are not touched. `active`: off on another page (the form stays mounted) and while an expense is being sent.
export function useDayRate(trip: Trip | undefined, home: Currency, active: boolean): string {
  const currency = trip && !trip.fixed_rate && trip.currency !== home ? trip.currency : null;
  const [, setArrived] = useState(0);
  useEffect(() => {
    if (!currency || !active) return undefined;
    let current = true;
    const ask = () => {
      if (document.visibilityState !== 'visible' || isFresh(knownRate(currency, home))) return;
      latestRate(currency, home).then(() => { if (current) setArrived((count) => count + 1); }, () => { /* the last known rate stays */ });
    };
    ask();
    // An app left open since yesterday, or a connection back.
    document.addEventListener('visibilitychange', ask);
    window.addEventListener('online', ask);
    return () => { current = false; document.removeEventListener('visibilitychange', ask); window.removeEventListener('online', ask); };
  }, [currency, home, active]);
  return trip ? tripRate(trip, home) : '1';
}
