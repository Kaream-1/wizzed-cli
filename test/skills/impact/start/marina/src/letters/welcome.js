import { spot } from '../berths/index.js';
import { boatOf, ownerOf } from '../marina.js';
import { visitOf, visits } from '../stays/index.js';
import { date } from '../text/index.js';

export function welcome(marina, stay) {
  const boat = boatOf(marina, stay.boat), { jetty, number } = spot(boat), visit = visitOf(marina, boat, stay);
  const again = visit > 1 ? ` This is your visit number ${visit}. You were here first on ${date(visits(marina, boat)[0].from)}.` : '';
  return `Welcome, ${ownerOf(marina, boat).name}! Your berth is number ${number} at jetty ${jetty}.${again}`;
}
