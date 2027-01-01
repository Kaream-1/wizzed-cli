import { boatOf, ownerOf } from '../marina.js';
import { priceOf } from '../money/index.js';
import { book, nightsOf } from '../stays/index.js';
import { money, plural } from '../text/index.js';

// Invoices are numbered in the order of the arrivals.
export function invoice(marina, stay) {
  const boat = boatOf(marina, stay.boat), number = book(marina).findIndex(s => s.id === stay.id) + 1;
  return `Invoice ${number} for ${ownerOf(marina, boat).name}\n${boat.name}, ${plural(nightsOf(stay), 'night')}: ${money(priceOf(marina, stay))}`;
}
