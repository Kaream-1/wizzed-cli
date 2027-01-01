import { boatOf } from '../marina.js';

export default (marina, day) => marina.stays.filter(s => s.from === day).map(s => `expect ${boatOf(marina, s.boat).name}`).join('\n') || 'nobody comes';
