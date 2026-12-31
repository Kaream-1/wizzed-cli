import type { Command } from '../types.ts';
import * as weight from '../weight/index.ts';

const VAN = 40000;
export const van: Command = office => {
  const all = office.orders.filter(o => o.state === 'open').reduce((sum, o) => sum + weight.weightOf(o), 0);
  return `${weight.weightText(all)} in the van, room for ${weight.weightText(VAN - all)}`;
};
