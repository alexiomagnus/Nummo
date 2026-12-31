// Pages visited before the current one, for Android/browser Back (user's request, 22 November: "exactly one step back",
// not always to "Nuova spesa"). Presentation state only, never saved: it starts empty at every launch.
//
// Each navigation to a different page adds the page being left; Back goes to the last one and drops it. "Fatto" of an
// account page goes back to the page it was opened from as a step back (see `done`), never adding the account page.
// The trail is capped: the oldest steps are forgotten, and Back from a page with an empty trail goes to "Nuova spesa"
// (the start), from where Back leaves the app.

export const maxTrail = 20;

export type Trail<T> = readonly T[];

export function visit<T>(trail: Trail<T>, from: T, to: T): Trail<T> {
  if (from === to) return trail;
  const next = [...trail, from];
  return next.length > maxTrail ? next.slice(next.length - maxTrail) : next;
}

// The page Back opens and the trail left, or null when Back has nowhere to go inside the app (start page, empty trail).
export function stepBack<T>(trail: Trail<T>, current: T, start: T): { to: T; trail: Trail<T> } | null {
  const last = trail[trail.length - 1];
  if (last !== undefined) return { to: last, trail: trail.slice(0, -1) };
  return current === start ? null : { to: start, trail };
}

// With Nuova spesa open beside the page, the page is the last step of the trail (`start` when it is empty): going elsewhere adds the new page
// there, and the form stays (31 December, on request). Closing the form is then a step back to the page in view.
export function visitBeside<T>(trail: Trail<T>, start: T, to: T): Trail<T> {
  const page = trail[trail.length - 1] ?? start;
  return page === to ? trail : [...visit(trail.slice(0, -1), page, to), to].slice(-maxTrail);
}

export function doneBeside<T>(trail: Trail<T>, start: T, returnTo: T): Trail<T> {
  const step = done(trail.slice(0, -1), trail[trail.length - 1] ?? start, returnTo);
  return [...step.trail, step.to].slice(-maxTrail);
}

// "Fatto" of an account page: back to the page it was opened from, dropping the account pages visited since (Impostazioni →
// Categorie → Fatto: Back afterwards must not reopen them). A plain visit when that page is no longer in the trail.
export function done<T>(trail: Trail<T>, current: T, returnTo: T): { to: T; trail: Trail<T> } {
  const at = trail.lastIndexOf(returnTo);
  return at >= 0 ? { to: returnTo, trail: trail.slice(0, at) } : { to: returnTo, trail: visit(trail, current, returnTo) };
}
