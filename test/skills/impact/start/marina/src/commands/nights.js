import { stayOf } from '../marina.js';
import { nightsOf } from '../stays/index.js';
import { plural } from '../text/index.js';

export default (marina, stay) => plural(nightsOf(stayOf(marina, stay)), 'night');
