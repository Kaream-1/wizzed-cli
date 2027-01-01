import { boatOf } from '../marina.js';
import { span } from '../stays/index.js';

// A berth is cleaned on the day on which its guest leaves.
export const toClean = (marina, day) => marina.stays.filter(s => span(s).last === day).map(s => boatOf(marina, s.boat).berth);
