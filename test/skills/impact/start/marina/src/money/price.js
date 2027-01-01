import { classOf } from '../boats/index.js';
import { boatOf } from '../marina.js';
import { nightsOf } from '../stays/index.js';
import { discount } from './discount.js';
import { A_NIGHT } from './tariff.js';

export function priceOf(marina, stay) {
  const boat = boatOf(marina, stay.boat), full = nightsOf(stay) * A_NIGHT[classOf(boat)];
  return full - Math.floor(full * discount(marina, boat, stay) / 100);
}
