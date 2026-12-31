import { format } from '../dates/format.ts';
import { customerOf } from '../office.ts';
import { due } from '../pay/due.ts';
import type { Command } from '../types.ts';

export const calendar: Command = office => office.orders.filter(o => o.state === 'open')
  .map(o => `${format(due(o, customerOf(office, o.customer)))} order ${o.id}`).join('\n');
