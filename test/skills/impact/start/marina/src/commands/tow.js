import { boatOf } from '../marina.js';
import { towMinutes } from '../service/tow.js';

export default (marina, boat) => `${towMinutes(boatOf(marina, boat))} minutes`;
