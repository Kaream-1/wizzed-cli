import { fits } from './fits.js';

export const search = (marina, boat) => marina.berths.filter(b => fits(boat, b));
