import { staysIn } from './list.js';

export const staysOf = (marina, boat) => staysIn(marina).filter(s => s.boat === boat.id);
