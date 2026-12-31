import type { Order } from '../types.ts';

export function cancel(order: Order): string {
  order.state = 'cancelled';
  return `order ${order.id} is cancelled`;
}
