import { needs } from '../boats/index.js';
import { boatOf } from '../marina.js';
import { span } from '../stays/index.js';
import { date, metres } from '../text/index.js';

export function confirmation(marina, stay) {
  const boat = boatOf(marina, stay.boat), { first, last } = span(stay);
  return `We keep ${metres(needs(boat).long)} for ${boat.name}, from ${date(first)} to ${date(last)}.`;
}
