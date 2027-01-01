import { meters } from '../service/power.js';
import { table } from '../text/index.js';

export default marina => table([...meters(marina)].map(([jetty, boats]) => [jetty, boats.map(b => b.berth).join(' ')]));
