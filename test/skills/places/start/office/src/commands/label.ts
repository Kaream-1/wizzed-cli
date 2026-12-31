import { format } from '../address/format.ts';
import { customerOf, orderOf } from '../office.ts';
import type { Command } from '../types.ts';
import { weightOf, weightText } from '../weight/index.ts';

export const label: Command = (office, [word]) => {
  const order = orderOf(office, word);
  return `${format(customerOf(office, order.customer))}\n${weightText(weightOf(order))}`;
};
