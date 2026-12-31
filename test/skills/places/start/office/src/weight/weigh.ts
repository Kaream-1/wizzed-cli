import type { Order } from '../types.ts';

export const weigh = (order: Order): number => order.pieces.reduce((sum, p) => sum + p.count * p.grams, 0);
