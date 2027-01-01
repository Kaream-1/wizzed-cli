import { boatOf } from '../marina.js';
import { lastVisit } from '../reports/last-visit.js';
import { date } from '../text/index.js';

export default (marina, boat) => date(lastVisit(marina, boatOf(marina, boat)).from);
