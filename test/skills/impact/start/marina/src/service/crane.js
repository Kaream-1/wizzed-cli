import { isHeavy, size } from '../boats/index.js';
import { Refused } from '../refused.js';

const LIMIT = 14;
export function cranePrice(boat) {
  if (size(boat) > LIMIT || isHeavy(boat)) throw new Refused(`${boat.name} is too big for the crane`);
  return 5000 + Math.ceil(size(boat)) * 400;
}
