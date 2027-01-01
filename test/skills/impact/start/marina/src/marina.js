import { readFileSync } from 'node:fs';
import { Refused } from './refused.js';

export const open = (file = new URL('../data/marina.json', import.meta.url)) => JSON.parse(readFileSync(file, 'utf8'));

const find = (list, id, what) => {
  const found = list.find(x => String(x.id) === String(id));
  if (!found) throw new Refused(`There is no ${what} "${id ?? ''}"`);
  return found;
};
export const boatOf = (marina, id) => find(marina.boats, id, 'boat');
export const berthOf = (marina, id) => find(marina.berths, id, 'berth');
export const stayOf = (marina, id) => find(marina.stays, id, 'stay');
export const ownerOf = (marina, boat) => find(marina.members, boat.owner, 'member');
