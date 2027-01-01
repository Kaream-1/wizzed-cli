import { pierOf } from '../berths/index.js';
import { needs } from '../boats/index.js';

// The tow boat starts at jetty A.
export const towMinutes = boat => (needs(boat).long > 11 ? 40 : 25) + (pierOf(boat) === 'A' ? 0 : 10);
