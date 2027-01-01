import { neighbours } from '../berths/index.js';
import { boatOf } from '../marina.js';

export default (marina, boat) => neighbours(marina, boatOf(marina, boat)).map(b => b.name).join(', ') || 'nobody';
