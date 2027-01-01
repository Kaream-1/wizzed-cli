import { pierOf } from '../berths/pier.js';
import { metres } from '../text/index.js';
import { lengthOf } from './length.js';

export const labelOf = boat => `${boat.name}, ${metres(lengthOf(boat))}, jetty ${pierOf(boat)}`;
