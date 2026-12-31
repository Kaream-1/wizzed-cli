import { isLow } from '../stock/low.ts';
import { total } from '../stock/total.ts';
import type { Command } from '../types.ts';

export const low: Command = office => [
  ...office.articles.filter(isLow).map(a => `${a.name}: ${a.stock} of ${a.least}`), `${total(office.articles)} pieces in all`,
].join('\n');
