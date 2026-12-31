import { format as address } from '../address/format.ts';
import { format } from '../money/format.ts';
import { total } from '../money/total.ts';
import { customerOf } from '../office.ts';
import type { Command } from '../types.ts';

export const statement: Command = (office, [word]) => {
  const customer = customerOf(office, word), orders = office.orders.filter(o => o.customer === customer.id);
  const sum = orders.map(total).reduce((a, b) => a + b, 0);
  return [address(customer), ...orders.map(o => `order ${o.id}: ${format(total(o))}`), `Sum: ${format(sum)}`].join('\n');
};
