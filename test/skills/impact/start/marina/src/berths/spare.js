import { needs } from '../boats/index.js';

export const spare = (boat, berth) => berth.long - needs(boat).long;
