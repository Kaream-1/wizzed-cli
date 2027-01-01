import { berthOf, boatOf } from '../marina.js';
import { overlaps } from '../stays/index.js';

export default (marina, berth, from, to) => {
  const { id } = berthOf(marina, berth);
  return marina.stays.some(s => boatOf(marina, s.boat).berth === id && overlaps(s, from, to)) ? 'taken' : 'free';
};
