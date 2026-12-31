import type { Customer } from '../types.ts';

export const dueDays = (customer: Customer): number => customer.kind === 'company' ? 30 : 14;
