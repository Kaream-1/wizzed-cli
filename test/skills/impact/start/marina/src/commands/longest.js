import { size } from '../boats/index.js';
import { longest } from '../reports/longest.js';
import { metres } from '../text/index.js';

export default marina => { const boat = longest(marina); return `${boat.name}, ${metres(size(boat))}`; };
