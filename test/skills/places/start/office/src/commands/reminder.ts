import { format } from '../dates/format.ts';
import { format as amount } from '../money/format.ts';
import { total } from '../money/total.ts';
import { customerOf, orderOf } from '../office.ts';
import { due } from '../pay/due.ts';
import type { Command } from '../types.ts';

export const reminder: Command = (office, [word]) => {
  const order = orderOf(office, word), customer = customerOf(office, order.customer);
  return `Dear ${customer.name}, please pay ${amount(total(order))} EUR for order ${order.id}. It was due on ${format(due(order, customer))}.`;
};
