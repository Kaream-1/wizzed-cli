import { format } from '../money/format.ts';
import { freight as costOf } from '../money/freight.ts';
import { orderOf } from '../office.ts';
import type { Command } from '../types.ts';

export const freight: Command = (office, [word]) => {
  const cost = costOf(orderOf(office, word));
  return cost ? `Freight: ${format(cost)}` : 'Freight: free';
};
