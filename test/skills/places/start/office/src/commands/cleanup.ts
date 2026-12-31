import { Refused } from '../refused.ts';
import { cancel } from '../steps/cancel.ts';
import type { Command } from '../types.ts';

export const cleanup: Command = (office, [day]) => {
  if (!day) throw new Refused('Before which day?');
  const old = office.orders.filter(o => o.state === 'open' && o.placed < day);
  return old.length ? old.map(cancel).join('\n') : 'Nothing is that old';
};
