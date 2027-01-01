import { between } from '../days/index.js';
import { endOf, visits } from '../stays/index.js';

export const gaps = (marina, boat) => visits(marina, boat).flatMap((s, i, all) => i ? [between(endOf(all[i - 1]), s.from)] : []);
