import { range } from '../days/index.js';
import { span } from '../stays/index.js';

export const nightsIn = (marina, month) => marina.stays.flatMap(s => { const { first, last } = span(s); return range(first, last); }).filter(day => day.startsWith(month)).length;
