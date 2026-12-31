import { add } from '../dates/add.ts';
import type { Customer, Order } from '../types.ts';
import { dueDays } from './due-days.ts';

export const due = (order: Order, customer: Customer): string => add(order.placed, dueDays(customer));
