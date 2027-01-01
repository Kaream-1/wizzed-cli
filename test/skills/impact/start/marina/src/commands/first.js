import { firstGuest } from '../reports/first-guest.js';
import { date } from '../text/index.js';

export default marina => { const { stay, boat } = firstGuest(marina); return `${boat.name} on ${date(stay.from)}`; };
