import { readFileSync } from 'node:fs';
import { Refused } from './refused.ts';
import type { Customer, Office, Order } from './types.ts';

export const open = (): Office => JSON.parse(readFileSync(new URL('../data/office.json', import.meta.url), 'utf8'));

export function orderOf(office: Office, word: string | undefined): Order {
  const order = office.orders.find(o => String(o.id) === word);
  if (!order) throw new Refused(`There is no order ${word}`);
  return order;
}

export function customerOf(office: Office, id: number | string | undefined): Customer {
  const customer = office.customers.find(c => String(c.id) === String(id));
  if (!customer) throw new Refused(`There is no customer ${id}`);
  return customer;
}
