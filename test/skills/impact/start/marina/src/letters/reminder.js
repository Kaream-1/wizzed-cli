import { Refused } from '../refused.js';
import { boatOf, ownerOf } from '../marina.js';
import { dueOn, priceOf } from '../money/index.js';
import { date, money } from '../text/index.js';

export function reminder(marina, stay) {
  if (stay.paid) throw new Refused(`Stay ${stay.id} is paid`);
  return `Dear ${ownerOf(marina, boatOf(marina, stay.boat)).name}, please pay ${money(priceOf(marina, stay))}. It was due on ${date(dueOn(stay))}.`;
}
