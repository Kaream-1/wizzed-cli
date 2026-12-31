import type { Order } from '../types.ts';

export const total = (order: Order): number => order.pieces.reduce((sum, p) => sum + p.count * p.cents, 0);
