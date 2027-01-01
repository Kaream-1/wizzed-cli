import { between } from '../days/index.js';
import { periodOf } from './period.js';

export function nightsOf(stay) {
  const { first, last } = periodOf(stay);
  return between(first, last);
}
