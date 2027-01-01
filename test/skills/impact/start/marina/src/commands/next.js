import { boatOf } from '../marina.js';
import { nextArrival } from '../reports/next-arrival.js';
import { date } from '../text/index.js';

export default (marina, day) => { const stay = nextArrival(marina, day); return stay ? `${boatOf(marina, stay.boat).name} on ${date(stay.from)}` : 'nobody'; };
