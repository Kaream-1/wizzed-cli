import { Refused } from '../refused.js';
import { visits } from '../stays/index.js';

export function lastVisit(marina, boat) {
  const stay = visits(marina, boat).at(-1);
  if (!stay) throw new Refused(`${boat.name} was never here`);
  return stay;
}
