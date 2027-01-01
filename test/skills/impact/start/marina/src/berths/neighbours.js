import { placeOf } from './place.js';

export function neighbours(marina, boat) {
  const { jetty, number } = placeOf(boat);
  return marina.boats.filter(other => {
    const there = placeOf(other);
    return there.jetty === jetty && Math.abs(there.number - number) === 1;
  });
}
