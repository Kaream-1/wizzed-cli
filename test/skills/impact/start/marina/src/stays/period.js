import { endOf } from './end.js';

export const periodOf = stay => ({ first: stay.from, last: endOf(stay) });
