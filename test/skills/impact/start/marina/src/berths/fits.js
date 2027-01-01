import { needs } from '../boats/index.js';

export function fits(boat, berth) {
  const { long, wide } = needs(boat);
  return long <= berth.long && wide <= berth.wide;
}
