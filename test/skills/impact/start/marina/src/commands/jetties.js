import { perJetty } from '../reports/jetties.js';
import { table } from '../text/index.js';

export default marina => table(perJetty(marina));
