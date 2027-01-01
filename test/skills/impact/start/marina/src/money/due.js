import { add } from '../days/index.js';
import { endOf } from '../stays/index.js';

export const dueOn = stay => add(endOf(stay), 14);
