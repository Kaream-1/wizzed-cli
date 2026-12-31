import { customerOf } from '../office.ts';
import { dueDays as days } from '../pay/due-days.ts';
import type { Command } from '../types.ts';

export const terms: Command = (office, [word]) => {
  const customer = customerOf(office, word);
  return `${customer.name}: ${days(customer)} days`;
};
