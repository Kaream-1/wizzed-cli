import { pierOf } from '../berths/index.js';

// [jetty, number of boats]
export function perJetty(marina) {
  const count = {};
  for (const boat of marina.boats) count[pierOf(boat)] = (count[pierOf(boat)] ?? 0) + 1;
  return Object.entries(count).sort();
}
