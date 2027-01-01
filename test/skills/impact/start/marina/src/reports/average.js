import { size } from '../boats/index.js';

export const average = marina => marina.boats.reduce((sum, b) => sum + size(b), 0) / marina.boats.length;
