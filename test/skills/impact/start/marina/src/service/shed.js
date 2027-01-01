import { needs } from '../boats/index.js';

const ROOM = 260;
// How much of the shed these boats fill, in per cent.
export const filled = boats => Math.round(boats.reduce((sum, b) => { const { long, wide } = needs(b); return sum + long * wide; }, 0) / ROOM * 100);
