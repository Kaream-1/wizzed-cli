import { staysOf } from './of-boat.js';

// 1 for the first visit of a boat.
export const visitOf = (marina, boat, stay) => staysOf(marina, boat).findIndex(s => s.id === stay.id) + 1;
