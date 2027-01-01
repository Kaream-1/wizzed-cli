import { add } from './add.js';

// All days from the first one on, without the day `to`.
export function range(from, to) {
  const days = [];
  for (let day = from; day < to; day = add(day, 1)) days.push(day);
  return days;
}
