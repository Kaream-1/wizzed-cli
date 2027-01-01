import { nightsIn } from '../reports/occupancy.js';
import { plural } from '../text/index.js';

export default (marina, month) => plural(nightsIn(marina, month), 'night');
