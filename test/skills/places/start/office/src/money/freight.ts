import type { Order } from '../types.ts';
import { total } from './total.ts';

const FREE = 10000;
export function freight(order: Order): number {
  if (order.express) return 1490;
  return total(order) >= FREE ? 0 : 690;
}
