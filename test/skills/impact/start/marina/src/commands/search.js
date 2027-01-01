import { search } from '../berths/index.js';
import { boatOf } from '../marina.js';

export default (marina, boat) => search(marina, boatOf(marina, boat)).map(b => b.id).join(', ') || 'no berth';
