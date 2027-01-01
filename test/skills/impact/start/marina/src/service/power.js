import { pierOf } from '../berths/index.js';
import { berthOf } from '../marina.js';

// The berths whose meter has to be read: Map(jetty → berths)
export const meters = marina => Map.groupBy(marina.boats.filter(b => berthOf(marina, b.berth).power), pierOf);
