import { format } from '../money/format.ts';
import { total } from '../money/total.ts';
import { customerOf } from '../office.ts';
import type { Command } from '../types.ts';

export const revenue: Command = office => {
  const sums = new Map<string, number>();
  for (const order of office.orders) {
    const { country } = customerOf(office, order.customer);
    sums.set(country, (sums.get(country) ?? 0) + total(order));
  }
  return [...sums].map(([country, sum]) => `${country}: ${format(sum)}`).join('\n');
};
