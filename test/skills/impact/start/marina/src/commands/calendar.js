import { boatOf } from '../marina.js';
import { span } from '../stays/index.js';
import { date } from '../text/index.js';

export default marina => marina.stays.map(s => `${date(span(s).first)} - ${date(span(s).last)} ${boatOf(marina, s.boat).name}`).join('\n');
