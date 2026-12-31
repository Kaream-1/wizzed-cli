import type { Customer } from '../types.ts';

export const format = (customer: Customer): string => `${customer.name}, ${customer.city} (${customer.country})`;
