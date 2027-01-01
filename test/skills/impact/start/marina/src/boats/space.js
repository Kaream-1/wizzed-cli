import { lengthOf } from './length.js';

// What a boat needs around it.
export const spaceOf = boat => ({ long: lengthOf(boat) + 1, wide: boat.beam + 0.6 });
