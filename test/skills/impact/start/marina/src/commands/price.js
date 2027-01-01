import { stayOf } from '../marina.js';
import { priceOf } from '../money/index.js';
import { money } from '../text/index.js';

export default (marina, stay) => money(priceOf(marina, stayOf(marina, stay)));
