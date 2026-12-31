import type { Command } from '../types.ts';
import { weightOf } from '../weight/index.ts';

const MOST = 5000;
export const pallet: Command = office => {
  const heavy = office.orders.filter(o => o.state === 'open' && weightOf(o) > MOST);
  return heavy.length ? heavy.map(o => `order ${o.id} needs a pallet`).join('\n') : 'No pallet';
};
