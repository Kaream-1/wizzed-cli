import { book } from '../stays/index.js';

export const nextArrival = (marina, day) => book(marina).find(s => s.from > day) ?? null;
