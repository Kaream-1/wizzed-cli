import { format } from '../money/format.ts';
import { total } from '../money/total.ts';
import type { Command } from '../types.ts';

export const best: Command = office => {
  const [first] = office.orders.toSorted((a, b) => total(b) - total(a));
  return first ? `order ${first.id}: ${format(total(first))} EUR` : 'There is no order';
};
