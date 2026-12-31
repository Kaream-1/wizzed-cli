import { format as address } from '../address/format.ts';
import { format as date } from '../dates/format.ts';
import { format } from '../money/format.ts';
import { total } from '../money/total.ts';
import { customerOf, orderOf } from '../office.ts';
import { dueDays } from '../pay/due-days.ts';
import type { Command } from '../types.ts';

export const invoice: Command = (office, [word]) => {
  const order = orderOf(office, word), customer = customerOf(office, order.customer);
  return [
    `Invoice ${order.id} of ${date(order.placed)}`, address(customer),
    ...order.pieces.map(p => `${p.count} x ${p.article}: ${format(p.count * p.cents)}`),
    `Total: ${format(total(order))}`, `To pay within ${dueDays(customer)} days`,
  ].join('\n');
};
