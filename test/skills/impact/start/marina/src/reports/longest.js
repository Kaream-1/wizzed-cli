import { size } from '../boats/index.js';

export const longest = marina => marina.boats.toSorted((a, b) => size(b) - size(a))[0];
