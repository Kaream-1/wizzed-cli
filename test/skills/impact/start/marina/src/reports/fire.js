import { spot } from '../berths/index.js';
import { ownerOf } from '../marina.js';

export const fireList = marina => marina.boats.map(b => `${spot(b).jetty}-${spot(b).number} ${b.name} (${ownerOf(marina, b).name})`).sort();
