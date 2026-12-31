import { orderOf } from '../office.ts';
import { Refused } from '../refused.ts';
import { stepOf } from '../steps/index.ts';
import type { Command } from '../types.ts';

export const batch: Command = (office, [text = '']) => text.split(';').map(part => {
  const [word = '', id] = part.trim().split(' '), step = stepOf(word);
  if (!step) throw new Refused(`There is no step "${word}"`);
  return step(orderOf(office, id));
}).join('\n');
