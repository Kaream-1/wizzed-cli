import type { Order } from '../types.ts';

export function send(order: Order): string {
  order.state = 'sent';
  return `order ${order.id} is sent`;
}
