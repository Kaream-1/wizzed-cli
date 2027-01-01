import { boatOf } from '../marina.js';
import { gaps } from '../reports/gaps.js';

export default (marina, boat) => gaps(marina, boatOf(marina, boat)).join(', ') || 'none';
