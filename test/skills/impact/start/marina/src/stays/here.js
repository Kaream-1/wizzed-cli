import { endOf } from './end.js';

export const isHere = (stay, day) => stay.from <= day && day < endOf(stay);
