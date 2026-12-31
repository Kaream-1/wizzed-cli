import { format as day } from '../dates/format.ts';
import * as money from '../money/format.ts';
import { total } from '../money/total.ts';
import { orderOf } from '../office.ts';
import type { Command } from '../types.ts';

export const receipt: Command = (office, [word]) => {
  const order = orderOf(office, word);
  return `${day(order.placed)} order ${order.id}: ${money.format(total(order))} EUR`;
};
