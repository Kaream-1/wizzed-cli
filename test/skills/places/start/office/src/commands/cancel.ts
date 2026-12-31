import { orderOf } from '../office.ts';
import { cancel as takeBack } from '../steps/cancel.ts';
import type { Command } from '../types.ts';

export const cancel: Command = (office, [word]) => takeBack(orderOf(office, word));
