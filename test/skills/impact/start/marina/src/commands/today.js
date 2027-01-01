import { boatOf } from '../marina.js';
import { isHere } from '../stays/index.js';

export default (marina, day) => marina.stays.filter(s => isHere(s, day)).map(s => boatOf(marina, s.boat).name).join(', ') || 'nobody';
