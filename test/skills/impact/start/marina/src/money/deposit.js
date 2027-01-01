import { add } from '../days/index.js';
import { span } from '../stays/index.js';

export const depositBack = stay => add(span(stay).last, 3);
