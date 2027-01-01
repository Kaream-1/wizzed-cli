import { size } from '../boats/index.js';
import { Refused } from '../refused.js';

export function washPrice(boat) {
  if (size(boat) >= 9) throw new Refused(`${boat.name} is too long for the wash`);
  return 3500;
}
