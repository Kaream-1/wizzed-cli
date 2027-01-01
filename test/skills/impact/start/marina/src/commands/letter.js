import { write } from '../letters/write.js';
import { stayOf } from '../marina.js';

export default (marina, kind, stay) => write(marina, kind, stayOf(marina, stay));
