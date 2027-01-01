import { periodOf } from './period.js';

// Whether somebody lies there in one of the nights from `from` on. `to` is a day of departure.
export function overlaps(stay, from, to) {
  const { first, last } = periodOf(stay);
  return first < to && from < last;
}
