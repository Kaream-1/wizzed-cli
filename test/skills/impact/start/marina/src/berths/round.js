import { placeOf } from './place.js';

const key = boat => { const { jetty, number } = placeOf(boat); return `${jetty}${String(number).padStart(3, '0')}`; };
export const inOrder = boats => boats.toSorted((a, b) => key(a) < key(b) ? -1 : 1);
