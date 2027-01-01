import { fits } from '../berths/index.js';
import { berthOf, boatOf } from '../marina.js';

export default (marina, boat, berth) => fits(boatOf(marina, boat), berthOf(marina, berth)) ? 'yes' : 'no';
