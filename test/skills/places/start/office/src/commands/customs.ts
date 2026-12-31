import { format } from '../money/format.ts';
import { total } from '../money/total.ts';
import { customerOf, orderOf } from '../office.ts';
import { Refused } from '../refused.ts';
import type { Command } from '../types.ts';
import { weightOf as heavy } from '../weight/index.ts';

const INSIDE = ['AT', 'DE'];
export const customs: Command = (office, [word]) => {
  const order = orderOf(office, word), { country } = customerOf(office, order.customer);
  if (INSIDE.includes(country)) throw new Refused(`Order ${order.id} stays in the European Union`);
  return `To ${country}, value ${format(total(order))} EUR, ${heavy(order)} g`;
};
