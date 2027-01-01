import { lengthOf } from './length.js';

export function classOf(boat) {
  const size = lengthOf(boat);
  return size <= 8 ? 'small' : size <= 12 ? 'medium' : 'large';
}
