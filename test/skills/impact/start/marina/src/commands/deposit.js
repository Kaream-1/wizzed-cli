import { stayOf } from '../marina.js';
import { depositBack } from '../money/index.js';
import { date } from '../text/index.js';

export default (marina, stay) => date(depositBack(stayOf(marina, stay)));
